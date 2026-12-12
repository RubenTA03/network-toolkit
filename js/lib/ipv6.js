// IPv6 helpers. An IPv6 address has 128 bits, far more than a JS Number can hold
// exactly (53 bits), so addresses are stored as BigInt values (written with an `n`
// suffix: 0n, 1n...). BigInt supports &, |, ~ and << on any size.
import { InputError, formatIPv4, parseIPv4 } from './ipv4.js';
import { mark, t } from './i18n.js';

const BITS = 128n;
const ALL_ONES = (1n << BITS) - 1n;

/**
 * Parse IPv6 text into { value: BigInt, prefix, zone }.
 * Accepts "::" compression, an embedded IPv4 tail (::ffff:192.0.2.1),
 * an optional zone ("fe80::1%eth0") and an optional prefix ("/64").
 */
export function parseIPv6(text) {
  let value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter an IPv6 address, for example 2001:db8::1/64.'));
  if (value.startsWith('[') && value.includes(']')) value = value.replace(/^\[([^\]]+)\]/, '$1'); // [addr] as in URLs

  let prefix = null;
  const slash = value.indexOf('/');
  if (slash !== -1) {
    const prefixText = value.slice(slash + 1);
    if (!/^\d{1,3}$/.test(prefixText) || Number(prefixText) > 128) {
      throw new InputError(t('"/{prefix}" is not a valid IPv6 prefix: use 0 to 128.', { prefix: prefixText }));
    }
    prefix = Number(prefixText);
    value = value.slice(0, slash);
  }

  let zone = null;
  const percent = value.indexOf('%');
  if (percent !== -1) {
    zone = value.slice(percent + 1);
    if (!/^[\w.-]+$/.test(zone)) throw new InputError(t('"%{zone}" is not a valid zone ID.', { zone }));
    value = value.slice(0, percent);
  }

  return { value: parseGroups(value), prefix, zone };
}

function parseGroups(address) {
  if (address === '') throw new InputError(t('The address part is empty.'));
  if ((address.match(/::/g) || []).length > 1) {
    throw new InputError(t('"::" can only appear once, otherwise the number of zero groups is ambiguous.'));
  }
  if (/:::/.test(address)) throw new InputError(t('":::" is not valid; use "::" for a run of zero groups.'));

  const [headText, tailText] = address.includes('::') ? address.split('::') : [address, null];
  const head = headText === '' ? [] : headText.split(':');
  const tail = tailText === null || tailText === '' ? [] : tailText.split(':');

  // An IPv4 tail like 192.0.2.1 counts as the last two 16-bit groups.
  const expandIPv4Tail = (groups) => {
    const last = groups[groups.length - 1];
    if (last === undefined || !last.includes('.')) return groups;
    const v4 = parseIPv4(last);
    return [...groups.slice(0, -1), (v4 >>> 16).toString(16), (v4 & 0xffff).toString(16)];
  };

  let headGroups = head;
  let tailGroups = tail;
  if (tailText === null) headGroups = expandIPv4Tail(head);
  else tailGroups = expandIPv4Tail(tail);

  for (const group of [...headGroups, ...tailGroups]) {
    if (!/^[0-9a-f]{1,4}$/i.test(group)) {
      throw new InputError(t('"{group}" is not a valid group: each group is 1 to 4 hex digits (0-9, a-f).', { group: group || t('(empty)') }));
    }
  }

  const count = headGroups.length + tailGroups.length;
  let groups;
  if (tailText === null) {
    if (count !== 8) throw new InputError(t('An IPv6 address has 8 groups; this one has {count}. Use "::" to skip zero groups.', { count }));
    groups = headGroups;
  } else {
    if (count > 7) throw new InputError(t('Too many groups ({count}) for an address that uses "::".', { count }));
    groups = [...headGroups, ...Array(8 - count).fill('0'), ...tailGroups];
  }

  return groups.reduce((acc, group) => (acc << 16n) | BigInt(`0x${group}`), 0n);
}

export function isValidIPv6(text) {
  try {
    parseIPv6(text);
    return true;
  } catch {
    return false;
  }
}

/** The 8 groups of an address as numbers 0..65535. */
export function toGroups(value) {
  const groups = [];
  for (let i = 7n; i >= 0n; i -= 1n) groups.push(Number((value >> (i * 16n)) & 0xffffn));
  return groups;
}

/** Full form: 2001:0db8:0000:0000:0000:0000:0000:0001 */
export function expandIPv6(value) {
  return toGroups(value)
    .map((g) => g.toString(16).padStart(4, '0'))
    .join(':');
}

/**
 * Canonical short form as defined in RFC 5952:
 * lowercase, no leading zeros, the LONGEST run of two or more zero groups becomes "::"
 * (the first one if there is a tie), and a single zero group is never shortened.
 * IPv4-mapped addresses keep the dotted IPv4 tail: ::ffff:192.0.2.1
 */
export function compressIPv6(value) {
  const groups = toGroups(value);

  if (isInPrefix(value, IPV4_MAPPED.value, 96)) {
    return `::ffff:${formatIPv4(Number(value & 0xffffffffn))}`;
  }

  let bestStart = -1;
  let bestLength = 0;
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i += 1;
      continue;
    }
    let j = i;
    while (j < 8 && groups[j] === 0) j += 1;
    if (j - i > bestLength) {
      bestStart = i;
      bestLength = j - i;
    }
    i = j;
  }

  const hex = groups.map((g) => g.toString(16));
  if (bestLength < 2) return hex.join(':');
  const head = hex.slice(0, bestStart).join(':');
  const tail = hex.slice(bestStart + bestLength).join(':');
  return `${head}::${tail}`;
}

export function prefixMask(prefix) {
  if (prefix === 0) return 0n;
  return (ALL_ONES << BigInt(128 - prefix)) & ALL_ONES;
}

export function isInPrefix(value, network, prefix) {
  const mask = prefixMask(prefix);
  return (value & mask) === (network & mask);
}

/** Network, last address and size of the prefix that contains `value`. */
export function describePrefix(value, prefix) {
  const mask = prefixMask(prefix);
  const network = value & mask;
  const last = network | (~mask & ALL_ONES);
  const size = 1n << BigInt(128 - prefix);
  return { network, last, prefix, size, hostBits: 128 - prefix };
}

/** "18446744073709551616" -> "18,446,744,073,709,551,616" */
export function formatBigCount(big) {
  return big.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

const range = (text, prefix, name, description) => ({ value: parseGroups(text), prefix, name, description });
const IPV4_MAPPED = range('::ffff:0:0', 96, mark('IPv4-mapped'), mark('Represents an IPv4 address inside IPv6 sockets (RFC 4291).'));

// Most specific first so the first match is the right answer.
const IPV6_TYPES = [
  range('::', 128, mark('Unspecified'), mark('The "no address" value, like 0.0.0.0 in IPv4.')),
  range('::1', 128, mark('Loopback'), mark('This host only, like 127.0.0.1.')),
  IPV4_MAPPED,
  range('64:ff9b::', 96, mark('NAT64 well-known prefix'), mark('IPv4 addresses translated for IPv6-only networks (RFC 6052).')),
  range('100::', 64, mark('Discard-only'), mark('Traffic is dropped on purpose, used for blackholing (RFC 6666).')),
  range('2001::', 32, mark('Teredo'), mark('IPv6 tunnelled over UDP/IPv4 (RFC 4380).')),
  range('2001:db8::', 32, mark('Documentation'), mark('Reserved for examples (RFC 3849), never routed.')),
  range('2002::', 16, mark('6to4'), mark('Old automatic tunnelling (RFC 3056).')),
  range('fc00::', 7, mark('Unique local address (ULA)'), mark('Private addressing, similar to RFC 1918 in IPv4 (RFC 4193). In practice fd00::/8.')),
  range('fe80::', 10, mark('Link-local'), mark('Every IPv6 interface has one; only valid on the local link, so it usually needs a zone (%eth0).')),
  range('ff00::', 8, mark('Multicast'), mark('One-to-many. IPv6 has no broadcast; multicast replaces it (ff02::1 = all nodes).')),
  range('2000::', 3, mark('Global unicast'), mark('Public, routable on the Internet.')),
];

const MULTICAST_SCOPES = {
  1: mark('interface-local'),
  2: mark('link-local'),
  4: mark('admin-local'),
  5: mark('site-local'),
  8: mark('organization-local'),
  14: mark('global'),
};

export function classifyIPv6(value) {
  const match = IPV6_TYPES.find((t) => isInPrefix(value, t.value, t.prefix));
  if (!match) {
    return { name: mark('Reserved / unassigned'), description: mark('Not in a range IANA has assigned for general use.'), range: null };
  }
  const result = {
    name: match.name,
    description: match.description,
    range: `${compressIPv6(match.value)}/${match.prefix}`,
  };
  if (match.name === 'Multicast') {
    const scope = Number((value >> 112n) & 0xfn);
    result.multicastScope = MULTICAST_SCOPES[scope] ?? t('scope {n}', { n: scope });
  }
  return result;
}

/**
 * If the interface ID (last 64 bits) was built with modified EUI-64, it contains
 * ff:fe in the middle and the MAC address can be recovered (flipping bit 7 back).
 */
export function eui64ToMac(value) {
  const iid = value & ((1n << 64n) - 1n);
  if (((iid >> 24n) & 0xffffn) !== 0xfffen) return null;
  const bytes = [];
  for (let i = 7n; i >= 0n; i -= 1n) bytes.push(Number((iid >> (i * 8n)) & 0xffn));
  bytes[0] ^= 0x02;
  const mac = [...bytes.slice(0, 3), ...bytes.slice(5)];
  return mac.map((b) => b.toString(16).padStart(2, '0')).join(':');
}

/** Reverse DNS name: one label per hex digit, reversed, under ip6.arpa. */
export function reverseDnsName6(value) {
  return expandIPv6(value).replace(/:/g, '').split('').reverse().join('.') + '.ip6.arpa';
}

/** Binary string of the 128 bits, grouped per 16-bit group. */
export function toBinaryGroups(value) {
  return toGroups(value).map((g) => g.toString(2).padStart(16, '0'));
}

/**
 * Everything the IPv6 tool shows in one call. defaultPrefix is used when the text has
 * no /prefix (a single address is a /128).
 */
export function analyzeIPv6(text, defaultPrefix = 128) {
  const { value, prefix, zone } = parseIPv6(text);
  const usedPrefix = prefix ?? defaultPrefix;
  const info = describePrefix(value, usedPrefix);
  const type = classifyIPv6(value);
  return {
    value,
    zone,
    prefix,
    expanded: expandIPv6(value),
    compressed: compressIPv6(value),
    type,
    network: info.network,
    networkCompressed: compressIPv6(info.network),
    lastCompressed: compressIPv6(info.last),
    networkExpanded: expandIPv6(info.network),
    size: info.size,
    usedPrefix,
    eui64Mac: eui64ToMac(value),
    reverse: reverseDnsName6(value),
    embeddedIPv4: type.name === 'IPv4-mapped' || type.name === 'NAT64 well-known prefix'
      ? formatIPv4(Number(value & 0xffffffffn))
      : null,
  };
}
