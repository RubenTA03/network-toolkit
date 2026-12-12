// MAC address parsing and formatting. Pure functions.
import { InputError } from './ipv4.js';
import { compressIPv6 } from './ipv6.js';
import { mark, t } from './i18n.js';

/**
 * Accept the notations different vendors print:
 *   00:1a:2b:3c:4d:5e (Linux, macOS)   00-1A-2B-3C-4D-5E (Windows)
 *   001a.2b3c.4d5e (Cisco)             001a2b3c4d5e (bare)
 * Returns 6 byte values.
 */
export function parseMac(text) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter a MAC address, for example 00:1A:2B:3C:4D:5E.'));

  const patterns = [
    /^([0-9a-f]{2})([:-])([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})\2([0-9a-f]{2})$/i,
    /^([0-9a-f]{4})\.([0-9a-f]{4})\.([0-9a-f]{4})$/i,
    /^([0-9a-f]{12})$/i,
  ];
  if (!patterns.some((p) => p.test(value))) {
    throw new InputError(
      t('"{value}" is not a MAC address. Use 12 hex digits, e.g. 00:1A:2B:3C:4D:5E, 00-1A-2B-3C-4D-5E or 001a.2b3c.4d5e.', { value }),
    );
  }
  const hex = value.replace(/[:.-]/g, '');
  return hex.match(/../g).map((pair) => Number.parseInt(pair, 16));
}

const hexByte = (b) => b.toString(16).padStart(2, '0');

export function formatMac(bytes) {
  const lower = bytes.map(hexByte);
  const bare = lower.join('');
  return {
    colon: lower.join(':'),
    colonUpper: lower.join(':').toUpperCase(),
    hyphen: lower.join('-').toUpperCase(),
    cisco: bare.match(/.{4}/g).join('.'),
    bare,
  };
}

/**
 * Read the two flag bits of the first byte:
 *  - bit 0 (I/G): 1 = group (multicast) address, 0 = individual (unicast)
 *  - bit 1 (U/L): 1 = locally administered (set by software, e.g. random MACs on
 *    phones or virtual machines), 0 = universally administered (burned in by the vendor)
 */
export function describeMac(bytes) {
  const first = bytes[0];
  const isBroadcast = bytes.every((b) => b === 0xff);
  const isMulticast = (first & 0x01) === 1;
  const isLocal = (first & 0x02) === 2;
  return {
    formats: formatMac(bytes),
    oui: bytes.slice(0, 3).map(hexByte).join(':').toUpperCase(),
    isBroadcast,
    isMulticast,
    isLocal,
    castType: isBroadcast ? mark('Broadcast') : isMulticast ? mark('Multicast (group)') : mark('Unicast (individual)'),
    adminType: isLocal ? mark('Locally administered') : mark('Universally administered (vendor OUI)'),
    isZero: bytes.every((b) => b === 0),
    eui64: macToEui64(bytes),
    // fe80::/64 + the EUI-64 interface ID, written in the RFC 5952 short form.
    linkLocal: compressIPv6((0xfe80n << 112n) | BigInt(`0x${macToEui64(bytes).replace(/:/g, '')}`)),
  };
}

/**
 * Modified EUI-64 (RFC 4291 appendix A): insert ff:fe in the middle of the MAC and
 * flip the U/L bit. SLAAC used it to build IPv6 interface IDs; modern systems prefer
 * random IDs for privacy (RFC 4941 / 7217).
 */
export function macToEui64(bytes) {
  const eui = [bytes[0] ^ 0x02, bytes[1], bytes[2], 0xff, 0xfe, bytes[3], bytes[4], bytes[5]];
  const groups = [];
  for (let i = 0; i < 8; i += 2) groups.push(hexByte(eui[i]) + hexByte(eui[i + 1]));
  return groups.join(':');
}
