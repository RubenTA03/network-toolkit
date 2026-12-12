// Subnet splitting and VLSM planning. Pure functions, no DOM.
import {
  InputError,
  blockSize,
  formatIPv4,
  networkAddress,
  prefixToMask,
  usableHostCount,
} from './ipv4.js';
import { rangeToCidrs } from './ranges.js';
import { t } from './i18n.js';

/** Rows above this are not listed, to keep the page responsive (a /8 split into /30s is 4 million rows). */
export const MAX_LISTED_SUBNETS = 1024;

function subnetRow(network, prefix, index) {
  const size = blockSize(prefix);
  const broadcast = network + size - 1;
  const hasBroadcast = prefix <= 30;
  return {
    index,
    network,
    prefix,
    cidr: `${formatIPv4(network)}/${prefix}`,
    firstHost: hasBroadcast ? network + 1 : network,
    lastHost: hasBroadcast ? broadcast - 1 : broadcast,
    broadcast: hasBroadcast ? broadcast : null,
    size,
    usableHosts: usableHostCount(prefix),
  };
}

/**
 * Split network/prefix into equal subnets.
 * `count` subnets need ceil(log2(count)) extra network bits; when count is not a power
 * of two the real number of subnets is rounded up (asking for 3 gives 4).
 * Alternatively pass `newPrefix` directly.
 */
export function splitNetwork(address, prefix, { count, newPrefix } = {}) {
  const network = networkAddress(address, prefix);
  let targetPrefix = newPrefix;

  if (targetPrefix === undefined) {
    if (!Number.isInteger(count) || count < 1) throw new InputError(t('Number of subnets must be a whole number of at least 1.'));
    targetPrefix = prefix + Math.ceil(Math.log2(count));
  }
  if (!Number.isInteger(targetPrefix) || targetPrefix < prefix) {
    throw new InputError(t('The new prefix must be /{prefix} or longer.', { prefix }));
  }
  if (targetPrefix > 32) {
    throw new InputError(t('A /{prefix} cannot be split into {count} subnets: that would need a prefix longer than /32.', { prefix, count }));
  }

  const total = 2 ** (targetPrefix - prefix);
  const size = blockSize(targetPrefix);
  const listed = Math.min(total, MAX_LISTED_SUBNETS);
  const subnets = [];
  for (let i = 0; i < listed; i += 1) {
    subnets.push(subnetRow(network + i * size, targetPrefix, i + 1));
  }

  return {
    parent: subnetRow(network, prefix, 0),
    newPrefix: targetPrefix,
    borrowedBits: targetPrefix - prefix,
    total,
    requested: count ?? total,
    subnets,
    truncated: total > listed,
  };
}

/**
 * Smallest prefix whose block fits `hosts` usable addresses. Uses the classic rule
 * hosts + 2 (network and broadcast), so the smallest subnet the planner gives is /30.
 */
export function prefixForHosts(hosts) {
  if (!Number.isInteger(hosts) || hosts < 1) throw new InputError(t('Each subnet needs at least 1 host.'));
  const needed = hosts + 2;
  const hostBits = Math.ceil(Math.log2(needed));
  if (hostBits > 32) throw new InputError(t('{hosts} hosts do not fit in any IPv4 subnet.', { hosts }));
  return 32 - hostBits;
}

/**
 * Parse the requirements textarea. One subnet per line, either "Name, hosts",
 * "Name: hosts", "Name hosts" or just "hosts".
 */
export function parseRequirements(text) {
  const lines = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));

  if (lines.length === 0) throw new InputError(t('Add at least one subnet, one per line, e.g. "Sales, 50".'));

  return lines.map((line, i) => {
    const match = line.match(/^(?:(.*?)[\s,:;=]+)?(\d+)$/);
    if (!match) throw new InputError(t('Line {n} ("{line}") must end with a host count, e.g. "Sales, 50".', { n: i + 1, line }));
    const hosts = Number(match[2]);
    if (hosts < 1) throw new InputError(t('Line {n}: the host count must be at least 1.', { n: i + 1 }));
    if (hosts > 2 ** 31) throw new InputError(t('Line {n}: {hosts} hosts is more than IPv4 can hold in one subnet.', { n: i + 1, hosts }));
    return { name: (match[1] || '').trim() || t('Subnet {n}', { n: i + 1 }), hosts };
  });
}

/**
 * VLSM: allocate the biggest subnets first. Because every block is a power of two and
 * blocks get smaller (or stay equal), the next free address is always correctly
 * aligned for the next block: no gaps are wasted between allocations.
 */
export function planVlsm(address, prefix, requirements) {
  const parentNetwork = networkAddress(address, prefix);
  const parentSize = blockSize(prefix);
  const parentEnd = parentNetwork + parentSize - 1;

  // Stable sort: equal sizes keep the order the user typed.
  const ordered = requirements
    .map((req, order) => ({ ...req, order, prefix: prefixForHosts(req.hosts) }))
    .sort((a, b) => a.prefix - b.prefix || a.order - b.order);

  let cursor = parentNetwork;
  const allocations = [];
  const unallocated = [];

  for (const req of ordered) {
    const size = blockSize(req.prefix);
    if (req.prefix < prefix || cursor + size - 1 > parentEnd) {
      unallocated.push({ name: req.name, hosts: req.hosts, prefix: req.prefix, size });
      continue;
    }
    const row = subnetRow(cursor, req.prefix, allocations.length + 1);
    allocations.push({
      ...row,
      name: req.name,
      hostsRequested: req.hosts,
      unusedHosts: row.usableHosts - req.hosts,
    });
    cursor += size;
  }

  const used = cursor - parentNetwork;
  const free = cursor <= parentEnd ? rangeToCidrs(cursor, parentEnd) : [];
  const requestedHosts = allocations.reduce((sum, a) => sum + a.hostsRequested, 0);

  return {
    parent: subnetRow(parentNetwork, prefix, 0),
    allocations,
    unallocated,
    free,
    usedAddresses: used,
    freeAddresses: parentSize - used,
    totalAddresses: parentSize,
    // Share of allocated addresses that are really needed by hosts.
    efficiency: used === 0 ? 0 : requestedHosts / used,
  };
}

/**
 * Build CSV text. Fields with commas, quotes or line breaks are quoted (RFC 4180).
 * Text cells that start with = + - @ tab or CR get a leading apostrophe, so a
 * spreadsheet shows them as text instead of running them as a formula (CSV injection).
 * Numbers are left alone.
 */
export function toCsv(header, rows) {
  const escape = (value) => {
    let text = value === null || value === undefined ? '' : String(value);
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [header, ...rows].map((row) => row.map(escape).join(',')).join('\r\n') + '\r\n';
}

/** CSV rows for a VLSM plan, free blocks included so the file shows the whole space. */
export function vlsmPlanToCsv(plan) {
  const header = [t('Name'), t('Hosts needed'), t('Network'), t('Prefix'), t('Mask'), t('First host'), t('Last host'), t('Broadcast'), t('Usable hosts'), t('Unused hosts')];
  const rows = plan.allocations.map((a) => [
    a.name,
    a.hostsRequested,
    formatIPv4(a.network),
    `/${a.prefix}`,
    formatIPv4(prefixToMask(a.prefix)),
    formatIPv4(a.firstHost),
    formatIPv4(a.lastHost),
    a.broadcast === null ? '' : formatIPv4(a.broadcast),
    a.usableHosts,
    a.unusedHosts,
  ]);
  for (const block of plan.free) {
    rows.push([t('(free)'), '', formatIPv4(block.network), `/${block.prefix}`, formatIPv4(prefixToMask(block.prefix)), '', '', '', '', '']);
  }
  for (const u of plan.unallocated) {
    rows.push([t('{name} (does not fit)', { name: u.name }), u.hosts, '', `/${u.prefix}`, '', '', '', '', '', '']);
  }
  return toCsv(header, rows);
}

export function splitToCsv(split) {
  const header = ['#', t('Network'), t('Prefix'), t('First host'), t('Last host'), t('Broadcast'), t('Usable hosts')];
  const rows = split.subnets.map((s) => [
    s.index,
    formatIPv4(s.network),
    `/${s.prefix}`,
    formatIPv4(s.firstHost),
    formatIPv4(s.lastHost),
    s.broadcast === null ? '' : formatIPv4(s.broadcast),
    s.usableHosts,
  ]);
  return toCsv(header, rows);
}

