// Split an IPv6 prefix into subnets of a longer prefix (e.g. a /48 site into /64 LANs).
// Addresses are BigInt, like in ipv6.js: a /48 has 65,536 /64 subnets, but a /32 split
// into /64 has 4,294,967,296, so the list is never built whole: only a page of it.
import { InputError } from './ipv4.js';
import { compressIPv6, parseIPv6, prefixMask } from './ipv6.js';
import { t } from './i18n.js';

export const PAGE_SIZE = 32;

function parseWholeNumber(text, message) {
  const value = String(text ?? '').trim().replace(/^\//, '');
  if (!/^\d+$/.test(value)) throw new InputError(message);
  return BigInt(value);
}

/** Read the "new prefix" field: "/64" or "64". */
export function parseNewPrefix(text) {
  const value = parseWholeNumber(text, t('Enter the new prefix length as a number from 1 to 128, for example 64.'));
  if (value < 1n || value > 128n) throw new InputError(t('An IPv6 prefix goes from /1 to /128.'));
  return Number(value);
}

/**
 * Plan the split. `network` must carry its prefix ("2001:db8:abcd::/48").
 * Returns the numbers that describe the split; use listSubnets() to get the rows.
 */
export function planSplit6(network, newPrefix) {
  const parsed = parseIPv6(network);
  if (parsed.prefix === null) throw new InputError(t('Add the prefix of the network to divide, for example 2001:db8:abcd::/48.'));
  if (!Number.isInteger(newPrefix) || newPrefix < 1 || newPrefix > 128) throw new InputError(t('An IPv6 prefix goes from /1 to /128.'));
  if (newPrefix <= parsed.prefix) {
    throw new InputError(t('The new prefix must be longer than /{prefix}: a subnet is smaller than the network it comes from.', { prefix: parsed.prefix }));
  }
  const base = parsed.value & prefixMask(parsed.prefix);
  const subnetBits = newPrefix - parsed.prefix;
  return {
    network: base,
    // True when the address typed had bits set after the prefix (2001:db8::1/48).
    hadHostBits: base !== parsed.value,
    prefix: parsed.prefix,
    newPrefix,
    subnetBits,
    count: 1n << BigInt(subnetBits),
    subnetSize: 1n << BigInt(128 - newPrefix),
    // Prefixes on a 4-bit boundary match one hex digit: easier to read and to delegate in reverse DNS.
    nibbleAligned: newPrefix % 4 === 0,
  };
}

/** One subnet of the plan by its number (0 = first). */
export function subnetAt(plan, index) {
  const i = BigInt(index);
  if (i < 0n || i >= plan.count) throw new InputError(t('Subnet numbers go from 0 to {last}.', { last: (plan.count - 1n).toString() }));
  const network = plan.network + i * plan.subnetSize;
  return {
    index: i,
    network,
    last: network + plan.subnetSize - 1n,
    cidr: `${compressIPv6(network)}/${plan.newPrefix}`,
  };
}

/** Read the "start at subnet number" field. Empty means 0. */
export function parseSubnetIndex(text, plan) {
  if (String(text ?? '').trim() === '') return 0n;
  const index = parseWholeNumber(text, t('Enter a subnet number, starting at 0.'));
  if (index >= plan.count) throw new InputError(t('Subnet numbers go from 0 to {last}.', { last: (plan.count - 1n).toString() }));
  return index;
}

/** A page of consecutive subnets starting at `start`. */
export function listSubnets(plan, start = 0n, limit = PAGE_SIZE) {
  const rows = [];
  for (let i = BigInt(start); i < plan.count && rows.length < limit; i += 1n) rows.push(subnetAt(plan, i));
  return rows;
}
