// Search and filter logic for the ports reference. Pure functions.
import { PORTS } from './ports-data.js';
import { mark } from './i18n.js';

/** IANA splits the 0-65535 space into three ranges. */
export function portRange(port) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) return null;
  if (port <= 1023) return { name: mark('Well-known'), description: mark('0-1023: system ports, binding them needs admin/root rights on most systems.') };
  if (port <= 49151) return { name: mark('Registered'), description: mark('1024-49151: registered with IANA for specific services.') };
  return { name: mark('Dynamic / ephemeral'), description: mark('49152-65535: picked at random by clients for outgoing connections.') };
}

/**
 * Filter the list.
 *  - query: a port number (exact match, or a range "20-25") or text found in service,
 *    description or category (case-insensitive, every word must match)
 *  - protocol: 'all' | 'TCP' | 'UDP'
 *  - category: 'all' or a category name
 *  - securityOnly: keep only entries with a security note
 */
export function filterPorts({ query = '', protocol = 'all', category = 'all', securityOnly = false } = {}, ports = PORTS) {
  const text = query.trim().toLowerCase();
  const rangeMatch = text.match(/^(\d{1,5})\s*-\s*(\d{1,5})$/);

  return ports.filter((entry) => {
    if (protocol !== 'all' && !entry.protocols.split('/').includes(protocol)) return false;
    if (category !== 'all' && entry.category !== category) return false;
    if (securityOnly && !entry.security) return false;
    if (text === '') return true;
    if (/^\d+$/.test(text)) return entry.port === Number(text);
    if (rangeMatch) return entry.port >= Number(rangeMatch[1]) && entry.port <= Number(rangeMatch[2]);

    const haystack = `${entry.port} ${entry.service} ${entry.description} ${entry.category} ${entry.security ?? ''}`.toLowerCase();
    return text.split(/\s+/).every((word) => haystack.includes(word));
  });
}
