// IPv4 mask conversions: prefix length, dotted mask, wildcard mask and host count.
// A wildcard mask is the inverse of the subnet mask (0.0.0.255 for /24); Cisco ACLs
// and OSPF network statements use it.
import {
  InputError, MAX_IPV4, blockSize, formatIPv4, maskToPrefix, parseIPv4, prefixToMask,
  toDottedBinary, toHex, usableHostCount,
} from './ipv4.js';
import { prefixForHosts } from './planner.js';
import { t } from './i18n.js';

export function wildcardMask(prefix) {
  return (~prefixToMask(prefix)) >>> 0;
}

/** How a block compares with a /24, the size most people picture: "4 × /24" or "1/8 of a /24". */
export function relativeTo24(prefix) {
  if (prefix <= 24) return { count: 2 ** (24 - prefix), fraction: 1 };
  return { count: 1, fraction: 2 ** (prefix - 24) };
}

/** Everything about one prefix length. */
export function describeMask(prefix) {
  const mask = prefixToMask(prefix);
  return {
    prefix,
    cidr: `/${prefix}`,
    mask: formatIPv4(mask),
    wildcard: formatIPv4(wildcardMask(prefix)),
    binary: toDottedBinary(mask),
    hex: toHex(mask),
    addresses: blockSize(prefix),
    usable: usableHostCount(prefix),
    hostBits: 32 - prefix,
    relative: relativeTo24(prefix),
  };
}

/** The 33 possible masks, /0 to /32. */
export function maskTable() {
  return Array.from({ length: 33 }, (_, prefix) => describeMask(prefix));
}

/**
 * Read a mask written in any of the usual ways. Returns { prefix, kind } where kind
 * says how it was understood: 'prefix', 'mask', 'wildcard' or 'hosts' (then `hosts`
 * holds the number asked for).
 *
 *   "/26", "26"            prefix length
 *   "255.255.255.192"      subnet mask
 *   "0.0.0.63"             wildcard mask
 *   "0xffffffc0"           mask in hexadecimal
 *   "50 hosts", "500"      smallest subnet that fits that many hosts
 */
export function parseMaskInput(text) {
  const value = String(text ?? '').trim().toLowerCase();
  if (value === '') throw new InputError(t('Enter a prefix (/24), a mask (255.255.255.0), a wildcard (0.0.0.255) or a number of hosts (50 hosts).'));

  const hosts = /^(\d+)\s*(?:h|hosts?|equipos?)$/.exec(value);
  if (hosts) return fromHosts(Number(hosts[1]));

  const prefix = /^\/?\s*(\d+)$/.exec(value);
  if (prefix) {
    const n = Number(prefix[1]);
    if (n <= 32) return { prefix: n, kind: 'prefix' };
    if (value.startsWith('/')) throw new InputError(t('/{n} is not a valid IPv4 prefix: it goes from /0 to /32.', { n }));
    // A bare number above 32 cannot be a prefix, so read it as hosts.
    return fromHosts(n);
  }

  if (/^0x[0-9a-f]{1,8}$/.test(value)) return fromMaskValue(Number.parseInt(value.slice(2), 16), value);
  return fromMaskValue(parseIPv4(value), value);
}

function fromHosts(hosts) {
  if (!Number.isSafeInteger(hosts) || hosts > MAX_IPV4) throw new InputError(t('{hosts} hosts do not fit in any IPv4 subnet.', { hosts }));
  return { prefix: prefixForHosts(hosts), kind: 'hosts', hosts };
}

function fromMaskValue(number, original) {
  try {
    return { prefix: maskToPrefix(number), kind: 'mask' };
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
  }
  try {
    return { prefix: maskToPrefix((~number) >>> 0), kind: 'wildcard' };
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
  }
  throw new InputError(t('{value} is neither a subnet mask nor a wildcard mask: the 1 bits must be together, with no gaps.', { value: original }));
}
