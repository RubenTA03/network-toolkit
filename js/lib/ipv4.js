// IPv4 maths. Pure functions only: no DOM, no globals, so they can be unit tested in Node.
//
// An IPv4 address is stored as an unsigned 32-bit integer held in a normal JS Number
// (range 0 .. 4294967295). JavaScript bitwise operators work on SIGNED 32-bit values,
// so every result of a bitwise operation is passed through `>>> 0` to turn it back
// into an unsigned number. Without that, 255.255.255.255 would become -1.

import { t, mark } from './i18n.js';

export const MAX_IPV4 = 0xffffffff; // 4294967295
const TOTAL_BITS = 32;

/** Error type for bad user input, so the UI can tell it apart from real bugs. */
export class InputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InputError';
  }
}

/**
 * Parse dotted-decimal text ("192.168.1.10") into an unsigned 32-bit integer.
 * Leading zeros ("010") are rejected on purpose: some systems read them as octal,
 * so "010.0.0.1" can mean 8.0.0.1 or 10.0.0.1 depending on the parser.
 */
export function parseIPv4(text) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter an IPv4 address, for example 192.168.1.10.'));

  const parts = value.split('.');
  if (parts.length !== 4) {
    throw new InputError(t('"{value}" is not a valid IPv4 address: it needs 4 numbers separated by dots.', { value }));
  }

  let result = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      throw new InputError(t('"{part}" is not a valid octet: use whole numbers from 0 to 255.', { part: part || t('(empty)') }));
    }
    if (part.length > 1 && part.startsWith('0')) {
      throw new InputError(t('"{part}" has a leading zero, which some systems read as octal. Write it without leading zeros.', { part }));
    }
    const octet = Number(part);
    if (octet > 255) throw new InputError(t('{octet} is out of range: each octet goes from 0 to 255.', { octet }));
    // Multiply instead of shifting so we never go through a signed 32-bit value.
    result = result * 256 + octet;
  }
  return result;
}

/** Convert an unsigned 32-bit integer back to dotted-decimal text. */
export function formatIPv4(value) {
  assertIPv4Int(value);
  return [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.');
}

export function isValidIPv4(text) {
  try {
    parseIPv4(text);
    return true;
  } catch {
    return false;
  }
}

function assertIPv4Int(value) {
  if (!Number.isInteger(value) || value < 0 || value > MAX_IPV4) {
    throw new RangeError(`Not an IPv4 integer: ${value}`);
  }
}

/** Parse a prefix length such as "24" or "/24". */
export function parsePrefix(text) {
  const value = String(text ?? '').trim().replace(/^\//, '');
  if (!/^\d{1,2}$/.test(value) || Number(value) > TOTAL_BITS) {
    throw new InputError(t('"{text}" is not a valid prefix length: use a number from 0 to 32.', { text }));
  }
  return Number(value);
}

/**
 * Prefix length -> subnet mask as an integer.
 * /0 is a special case: in JS, `x << 32` is the same as `x << 0` (the shift count is
 * taken modulo 32), so the general formula would wrongly return 255.255.255.255.
 */
export function prefixToMask(prefix) {
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > TOTAL_BITS) {
    throw new RangeError(`Prefix must be 0-32, got ${prefix}`);
  }
  if (prefix === 0) return 0;
  return (MAX_IPV4 << (TOTAL_BITS - prefix)) >>> 0;
}

/**
 * Subnet mask integer -> prefix length, or throws if the mask is not contiguous.
 * A valid mask is some 1s followed only by 0s. Its inverse (the wildcard) is then
 * of the form 0..01..1, and for such numbers `w & (w + 1)` is always 0.
 */
export function maskToPrefix(mask) {
  assertIPv4Int(mask);
  const wildcard = ~mask >>> 0;
  // Use Number arithmetic for w + 1: 0xffffffff + 1 must not wrap to 0 here.
  if (wildcard !== MAX_IPV4 && (wildcard & (wildcard + 1)) !== 0) {
    throw new InputError(t('{mask} is not a valid subnet mask: the 1 bits must be contiguous from the left.', { mask: formatIPv4(mask) }));
  }
  return TOTAL_BITS - countOnes(wildcard);
}

function countOnes(value) {
  let count = 0;
  let rest = value;
  while (rest > 0) {
    count += rest & 1;
    rest >>>= 1;
  }
  return count;
}

/** Parse either "24", "/24" or a dotted mask "255.255.255.0" into a prefix length. */
export function parseMaskOrPrefix(text) {
  const value = String(text ?? '').trim();
  if (value.includes('.')) return maskToPrefix(parseIPv4(value));
  return parsePrefix(value);
}

/**
 * Parse the formats people actually type:
 *   "10.0.0.5/24", "10.0.0.5 /24", "10.0.0.5 255.255.255.0", "10.0.0.5/255.255.255.0"
 * A bare address is treated as /32 only when `defaultPrefix` is given.
 */
export function parseCidr(text, { defaultPrefix } = {}) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter an address with a prefix, for example 192.168.1.10/24.'));

  const match = value.match(/^([^\s/]+)\s*(?:\/\s*|\s+)(\S+)$/);
  if (!match) {
    if (defaultPrefix !== undefined) return { address: parseIPv4(value), prefix: defaultPrefix };
    throw new InputError(t('"{value}" is missing a prefix. Add /24 or a mask such as 255.255.255.0.', { value }));
  }
  return { address: parseIPv4(match[1]), prefix: parseMaskOrPrefix(match[2]) };
}

/** Number of addresses in a block of the given prefix (2^(32-prefix)). */
export function blockSize(prefix) {
  return 2 ** (TOTAL_BITS - prefix);
}

/**
 * Usable host addresses for a prefix.
 * /31 is the point-to-point exception from RFC 3021: no network or broadcast
 * address, both addresses are hosts. /32 is a single host route.
 */
export function usableHostCount(prefix) {
  if (prefix === 32) return 1;
  if (prefix === 31) return 2;
  return blockSize(prefix) - 2;
}

export function networkAddress(address, prefix) {
  return (address & prefixToMask(prefix)) >>> 0;
}

export function broadcastAddress(address, prefix) {
  return (networkAddress(address, prefix) | ~prefixToMask(prefix)) >>> 0;
}

/** Classful class of an address. Historic only (CIDR replaced it in 1993), but still asked about. */
export function addressClass(address) {
  const firstOctet = address >>> 24;
  if (firstOctet < 128) return 'A';
  if (firstOctet < 192) return 'B';
  if (firstOctet < 224) return 'C';
  if (firstOctet < 240) return 'D';
  return 'E';
}

const CLASS_DEFAULT_PREFIX = { A: 8, B: 16, C: 24 };

// Special-purpose ranges, mostly from the IANA IPv4 Special-Purpose Address Registry (RFC 6890).
// `scope` drives the colour badge in the UI: private, public, special.
const SPECIAL_RANGES = [
  ['0.0.0.0', 8, mark('This network'), mark('Source-only "this host on this network" (RFC 1122). 0.0.0.0 also means "any address" when a service listens on it.'), 'special'],
  ['10.0.0.0', 8, mark('Private (RFC 1918)'), mark('Private network space, not routed on the Internet. Needs NAT to reach it.'), 'private'],
  ['100.64.0.0', 10, mark('Shared address space / CGNAT (RFC 6598)'), mark('Used by ISPs for carrier-grade NAT between the customer router and the ISP.'), 'special'],
  ['127.0.0.0', 8, mark('Loopback (RFC 1122)'), mark('Traffic never leaves the host. 127.0.0.1 is "localhost".'), 'special'],
  ['169.254.0.0', 16, mark('Link-local / APIPA (RFC 3927)'), mark('Self-assigned when DHCP fails. Seeing it on a PC usually means "no DHCP answer".'), 'special'],
  ['172.16.0.0', 12, mark('Private (RFC 1918)'), mark('Private network space (172.16.0.0 - 172.31.255.255), not routed on the Internet.'), 'private'],
  ['192.0.0.0', 24, mark('IETF protocol assignments (RFC 6890)'), mark('Reserved for specific protocols.'), 'special'],
  ['192.0.2.0', 24, mark('Documentation TEST-NET-1 (RFC 5737)'), mark('Reserved for examples in documentation. Never used on real networks.'), 'special'],
  ['192.88.99.0', 24, mark('6to4 relay anycast (deprecated, RFC 7526)'), mark('Former 6to4 relay range.'), 'special'],
  ['192.168.0.0', 16, mark('Private (RFC 1918)'), mark('Private network space, the usual home and small-office range.'), 'private'],
  ['198.18.0.0', 15, mark('Benchmarking (RFC 2544)'), mark('Reserved for network device performance testing.'), 'special'],
  ['198.51.100.0', 24, mark('Documentation TEST-NET-2 (RFC 5737)'), mark('Reserved for examples in documentation.'), 'special'],
  ['203.0.113.0', 24, mark('Documentation TEST-NET-3 (RFC 5737)'), mark('Reserved for examples in documentation.'), 'special'],
  ['224.0.0.0', 4, mark('Multicast (RFC 5771)'), mark('One-to-many traffic (class D). 224.0.0.0/24 stays on the local link.'), 'special'],
  ['240.0.0.0', 4, mark('Reserved (class E, RFC 1112)'), mark('Reserved for future use; most systems refuse to use it.'), 'special'],
  ['255.255.255.255', 32, mark('Limited broadcast (RFC 919)'), mark('Broadcast to every host on the local segment; routers never forward it.'), 'special'],
].map(([network, prefix, name, description, scope]) => ({
  network: parseIPv4(network),
  prefix,
  name,
  description,
  scope,
}));

/**
 * Find the special-purpose range an address belongs to. When ranges overlap
 * (255.255.255.255 is also inside 240.0.0.0/4) the most specific one wins.
 */
export function classifyIPv4(address) {
  const matches = SPECIAL_RANGES.filter((range) => networkAddress(address, range.prefix) === range.network);
  if (matches.length === 0) {
    return {
      name: t('Public (globally routable)'),
      description: t('Not in any reserved range, so it can be reached on the Internet.'),
      scope: 'public',
      range: null,
    };
  }
  const best = matches.reduce((a, b) => (b.prefix > a.prefix ? b : a));
  return {
    name: t(best.name),
    description: t(best.description),
    scope: best.scope,
    range: `${formatIPv4(best.network)}/${best.prefix}`,
  };
}

/** Everything the subnet calculator shows, computed in one place. */
export function describeSubnet(address, prefix) {
  const mask = prefixToMask(prefix);
  const network = networkAddress(address, prefix);
  const broadcast = broadcastAddress(address, prefix);
  const total = blockSize(prefix);

  // /31 and /32 have no separate network/broadcast addresses, so every address is a host.
  const hasBroadcast = prefix <= 30;
  const firstHost = hasBroadcast ? network + 1 : network;
  const lastHost = hasBroadcast ? broadcast - 1 : broadcast;
  const ipClass = addressClass(address);

  let role = 'host';
  if (hasBroadcast && address === network) role = 'network';
  else if (hasBroadcast && address === broadcast) role = 'broadcast';

  return {
    address,
    prefix,
    mask,
    wildcard: ~mask >>> 0,
    network,
    broadcast: hasBroadcast ? broadcast : null,
    firstHost,
    lastHost,
    totalAddresses: total,
    usableHosts: usableHostCount(prefix),
    ipClass,
    classDefaultPrefix: CLASS_DEFAULT_PREFIX[ipClass] ?? null,
    classification: classifyIPv4(address),
    role,
    reverseName: reverseDnsName(address),
  };
}

/** 32-character string of 0s and 1s, most significant bit first. */
export function toBinaryString(value) {
  assertIPv4Int(value);
  return value.toString(2).padStart(TOTAL_BITS, '0');
}

/** "11000000.10101000.00000001.00001010" */
export function toDottedBinary(value) {
  return toBinaryString(value).match(/.{8}/g).join('.');
}

/** "0xC0A8010A" */
export function toHex(value) {
  assertIPv4Int(value);
  return '0x' + value.toString(16).toUpperCase().padStart(8, '0');
}

/** PTR name used for reverse DNS: 10.1.168.192.in-addr.arpa */
export function reverseDnsName(address) {
  return formatIPv4(address).split('.').reverse().join('.') + '.in-addr.arpa';
}

/**
 * Accept an IPv4 address written in any common notation and return the integer:
 * dotted decimal, a plain integer, hex (0x...) or 32 binary digits (dots allowed).
 */
export function parseAnyIPv4Notation(text) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter an address in decimal, integer, hex or binary form.'));

  if (/^0x[0-9a-f]{1,8}$/i.test(value)) return Number.parseInt(value.slice(2), 16);

  const binary = value.replace(/[.\s]/g, '');
  if (/^[01]{32}$/.test(binary) && (value.includes('.') || value.length === 32)) {
    return Number.parseInt(binary, 2);
  }

  if (/^\d+$/.test(value)) {
    const number = Number(value);
    if (number > MAX_IPV4) throw new InputError(t('{value} is bigger than 4294967295, the largest IPv4 value.', { value }));
    return number;
  }

  if (value.includes('.')) return parseIPv4(value);
  throw new InputError(t('"{value}" is not recognised. Try 192.168.1.10, 3232235786, 0xC0A8010A or 32 binary digits.', { value }));
}

/** Simple check used by several tools. */
export function isInSubnet(address, network, prefix) {
  return networkAddress(address, prefix) === networkAddress(network, prefix);
}
