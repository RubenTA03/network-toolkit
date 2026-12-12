// IP ranges <-> CIDR blocks, route aggregation and "same subnet" checks. Pure functions.
import {
  InputError,
  formatIPv4,
  networkAddress,
  parseCidr,
  parseIPv4,
} from './ipv4.js';
import { t } from './i18n.js';

/**
 * Cover the range start..end (inclusive) with the fewest CIDR blocks.
 * At each step take the biggest block that (1) starts exactly at `start`, i.e.
 * `start` is a multiple of the block size, and (2) does not go past `end`.
 * Plain arithmetic is used instead of bitwise operators because block sizes can
 * reach 2^32, which does not fit in a 32-bit integer.
 */
export function rangeToCidrs(start, end) {
  if (start > end) throw new InputError(t('The first address must not be greater than the last address.'));
  const blocks = [];
  let current = start;
  while (current <= end) {
    let hostBits = 32;
    while (hostBits > 0 && (current % 2 ** hostBits !== 0 || current + 2 ** hostBits - 1 > end)) {
      hostBits -= 1;
    }
    blocks.push({ network: current, prefix: 32 - hostBits, cidr: `${formatIPv4(current)}/${32 - hostBits}` });
    current += 2 ** hostBits;
  }
  return blocks;
}

/** "10.0.0.0/24" -> { start, end } */
export function cidrToRange(network, prefix) {
  const start = networkAddress(network, prefix);
  return { start, end: start + 2 ** (32 - prefix) - 1 };
}

/**
 * Parse one line of the range tool: "a.b.c.d - e.f.g.h", "a.b.c.d/nn" or a single address.
 * Returns { start, end }.
 */
export function parseRangeOrCidr(text) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter a range (10.0.0.0 - 10.0.0.255), a CIDR block or an address.'));

  const dash = value.split(/\s*-\s*/);
  if (dash.length === 2) {
    const start = parseIPv4(dash[0]);
    const end = parseIPv4(dash[1]);
    if (start > end) throw new InputError(t('In "{value}" the first address is greater than the last one.', { value }));
    return { start, end };
  }
  if (value.includes('/')) {
    const { address, prefix } = parseCidr(value);
    return cidrToRange(address, prefix);
  }
  const single = parseIPv4(value);
  return { start: single, end: single };
}

/**
 * Merge a list of ranges/CIDRs into the smallest equivalent CIDR list
 * (what a router does with route aggregation). Overlapping and adjacent ranges are joined.
 */
export function aggregate(lines) {
  const ranges = lines.map((line, i) => {
    try {
      return parseRangeOrCidr(line);
    } catch (error) {
      throw new InputError(t('Line {n}: {message}', { n: i + 1, message: error.message }));
    }
  });
  if (ranges.length === 0) throw new InputError(t('Enter at least one range or CIDR block.'));

  ranges.sort((a, b) => a.start - b.start);
  const merged = [{ ...ranges[0] }];
  for (const range of ranges.slice(1)) {
    const last = merged[merged.length - 1];
    // +1 so that adjacent ranges (…255 and …0 of the next block) are merged too.
    if (range.start <= last.end + 1) last.end = Math.max(last.end, range.end);
    else merged.push({ ...range });
  }

  return {
    ranges: merged,
    blocks: merged.flatMap((range) => rangeToCidrs(range.start, range.end)),
    totalAddresses: merged.reduce((sum, r) => sum + (r.end - r.start + 1), 0),
  };
}

/**
 * Smallest single CIDR block containing every address from start to end ("supernet").
 * It is the common leading bits of the lowest and highest address.
 */
export function supernet(start, end) {
  let prefix = 32;
  while (prefix > 0 && networkAddress(start, prefix) !== networkAddress(end, prefix)) prefix -= 1;
  const network = networkAddress(start, prefix);
  const size = 2 ** (32 - prefix);
  return {
    network,
    prefix,
    cidr: `${formatIPv4(network)}/${prefix}`,
    size,
    // Addresses included by the supernet that were not in the original range.
    extraAddresses: size - (end - start + 1),
  };
}

/**
 * Do two hosts consider each other "local"? Each host uses ITS OWN mask to decide:
 * if the other address is inside its subnet it sends ARP directly, otherwise it sends
 * the packet to its default gateway. With mismatched masks the answer can differ per side.
 */
export function compareHosts(a, prefixA, b, prefixB = prefixA) {
  const aNetwork = networkAddress(a, prefixA);
  const bNetwork = networkAddress(b, prefixB);
  const aSeesB = networkAddress(b, prefixA) === aNetwork;
  const bSeesA = networkAddress(a, prefixB) === bNetwork;
  return {
    aNetwork,
    bNetwork,
    aSeesBLocal: aSeesB,
    bSeesALocal: bSeesA,
    sameSubnet: aSeesB && bSeesA && prefixA === prefixB,
    masksMatch: prefixA === prefixB,
    commonPrefix: supernet(Math.min(a, b), Math.max(a, b)).prefix,
  };
}
