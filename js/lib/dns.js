// DNS over HTTPS (DoH) client using the JSON format offered by public resolvers.
// The network call takes `fetch` as a parameter so tests can pass a fake one:
// the parsing and fallback logic is then tested without touching the Internet.
import { InputError, isValidIPv4, parseIPv4, reverseDnsName } from './ipv4.js';
import { isValidIPv6, parseIPv6, reverseDnsName6 } from './ipv6.js';
import { mark, t } from './i18n.js';

export const PROVIDERS = [
  { id: 'cloudflare', name: 'Cloudflare (1.1.1.1)', url: 'https://cloudflare-dns.com/dns-query' },
  { id: 'google', name: 'Google Public DNS (8.8.8.8)', url: 'https://dns.google/resolve' },
];

/** Record types offered in the UI, in the order "query all" runs them. */
export const QUERY_TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'NS', 'TXT', 'SOA', 'CAA'];

// Numeric type codes from the IANA DNS parameters registry. Answers use numbers.
export const TYPE_CODES = {
  A: 1, NS: 2, CNAME: 5, SOA: 6, PTR: 12, MX: 15, TXT: 16, AAAA: 28,
  SRV: 33, DS: 43, RRSIG: 46, DNSKEY: 48, SVCB: 64, HTTPS: 65, CAA: 257,
};
const TYPE_NAMES = Object.fromEntries(Object.entries(TYPE_CODES).map(([name, code]) => [code, name]));

export function typeName(code) {
  return TYPE_NAMES[code] ?? `TYPE${code}`;
}

// Response codes (RCODE) with a plain-language explanation for the user.
export const RCODES = {
  0: ['NOERROR', mark('The query succeeded.')],
  1: ['FORMERR', mark('The resolver could not understand the query.')],
  2: ['SERVFAIL', mark('The resolver could not get an answer, often a broken DNSSEC signature or unreachable name servers.')],
  3: ['NXDOMAIN', mark('The domain does not exist. Check the spelling.')],
  4: ['NOTIMP', mark('The resolver does not support this kind of query.')],
  5: ['REFUSED', mark('The resolver refused to answer.')],
};

export function describeRcode(code) {
  const [name, meaning] = RCODES[code] ?? [`RCODE ${code}`, mark('Unexpected response code.')];
  return { code, name, meaning };
}

/**
 * Clean what the user typed into a domain name:
 * strips "https://", paths, ports and the trailing dot, lowercases, and converts
 * international names (IDN, e.g. "españa.es") to punycode with the URL parser.
 */
export function normalizeDomain(text) {
  let value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter a domain, for example example.com.'));

  value = value.replace(/^[a-z][a-z0-9+.-]*:\/\//i, ''); // scheme
  value = value.split(/[/?#]/)[0]; // path, query, fragment
  value = value.replace(/^[^@]*@/, ''); // user@ part of a URL
  value = value.replace(/:\d+$/, ''); // port
  value = value.replace(/\.$/, '').toLowerCase();

  if (!/^[\x00-\x7f]*$/.test(value)) {
    try {
      value = new URL(`http://${value}`).hostname;
    } catch {
      throw new InputError(t('"{name}" is not a valid domain name.', { name: text }));
    }
  }

  if (value.length > 253) throw new InputError(t('A domain name can be at most 253 characters long.'));
  const labels = value.split('.');
  for (const label of labels) {
    if (label.length === 0) throw new InputError(t('"{name}" has an empty label (two dots together or a leading dot).', { name: value }));
    if (label.length > 63) throw new InputError(t('"{label}…" is longer than 63 characters, the limit for one label.', { label: label.slice(0, 20) }));
    // Underscore is allowed because service records use it (_dmarc, _sip._tcp).
    if (!/^[a-z0-9_]([a-z0-9_-]*[a-z0-9_])?$/.test(label)) {
      throw new InputError(t('"{label}" is not a valid label: use letters, digits and hyphens, not at the start or end.', { label }));
    }
  }
  return value;
}

/**
 * Decide what to query. An IP address becomes a reverse (PTR) lookup,
 * anything else is validated as a domain name.
 */
export function prepareQuery(text, type) {
  const value = String(text ?? '').trim();
  if (isValidIPv4(value)) {
    return { name: reverseDnsName(parseIPv4(value)), type: 'PTR', reverseOf: value };
  }
  if (value.includes(':') && isValidIPv6(value)) {
    return { name: reverseDnsName6(parseIPv6(value).value), type: 'PTR', reverseOf: value };
  }
  if (!QUERY_TYPES.includes(type) && type !== 'PTR') throw new InputError(t('Unsupported record type: {type}', { type }));
  return { name: normalizeDomain(value), type, reverseOf: null };
}

export function buildQueryUrl(provider, name, type) {
  const params = new URLSearchParams({ name, type });
  return `${provider.url}?${params}`;
}

/** TXT data arrives as one or more quoted strings; join them for display. */
function unquoteTxt(data) {
  const parts = data.match(/"((?:[^"\\]|\\.)*)"/g);
  if (!parts) return data;
  return parts.map((p) => p.slice(1, -1).replace(/\\(.)/g, '$1')).join('');
}

/**
 * Split record data into labelled fields where it helps (MX, SOA, CAA),
 * so the UI can show "priority 10 → mail.example.com" instead of raw text.
 */
export function formatRecordData(type, data) {
  const text = String(data ?? '');
  const parts = text.split(/\s+/);
  switch (type) {
    case 'MX':
      return { text, fields: { priority: parts[0], exchange: parts[1] } };
    case 'SOA':
      return {
        text,
        fields: {
          primary: parts[0], admin: parts[1], serial: parts[2],
          refresh: parts[3], retry: parts[4], expire: parts[5], minimum: parts[6],
        },
      };
    case 'CAA':
      return { text, fields: { flags: parts[0], tag: parts[1], value: parts.slice(2).join(' ').replace(/^"|"$/g, '') } };
    case 'TXT':
      return { text: unquoteTxt(text), fields: null };
    default:
      return { text, fields: null };
  }
}

/** Convert the provider's JSON into a stable shape for the UI. */
export function parseDohResponse(json) {
  if (!json || typeof json.Status !== 'number') throw new Error(t('The resolver returned an unexpected response.'));
  const mapRecords = (list = []) =>
    list.map((r) => {
      const type = typeName(r.type);
      return { name: r.name, type, ttl: r.TTL, ...formatRecordData(type, r.data) };
    });
  return {
    status: describeRcode(json.Status),
    truncated: Boolean(json.TC),
    recursionAvailable: Boolean(json.RA),
    // AD = "authenticated data": the resolver validated the DNSSEC signatures.
    dnssecValidated: Boolean(json.AD),
    answers: mapRecords(json.Answer),
    authority: mapRecords(json.Authority),
    comment: json.Comment ?? null,
  };
}

/** Human-readable TTL: 3600 -> "1h", 86400 -> "1d", 90 -> "1m 30s". */
export function formatTtl(seconds) {
  if (!Number.isFinite(seconds)) return '';
  const units = [['d', 86400], ['h', 3600], ['m', 60], ['s', 1]];
  let rest = seconds;
  const out = [];
  for (const [label, size] of units) {
    if (rest >= size) {
      out.push(`${Math.floor(rest / size)}${label}`);
      rest %= size;
    }
  }
  return out.length ? out.join(' ') : '0s';
}

export class DnsError extends Error {
  constructor(message, kind) {
    super(message);
    this.name = 'DnsError';
    this.kind = kind; // 'timeout' | 'network' | 'http' | 'format'
  }
}

async function queryProvider(provider, name, type, { fetchImpl, timeoutMs, now }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = now();
  try {
    const response = await fetchImpl(buildQueryUrl(provider, name, type), {
      headers: { accept: 'application/dns-json' },
      signal: controller.signal,
    });
    if (!response.ok) throw new DnsError(t('{provider} answered HTTP {status}.', { provider: provider.name, status: response.status }), 'http');
    let json;
    try {
      json = await response.json();
    } catch {
      throw new DnsError(t('{provider} did not return valid JSON.', { provider: provider.name }), 'format');
    }
    return { ...parseDohResponse(json), provider, elapsedMs: Math.round(now() - started) };
  } catch (error) {
    if (error instanceof DnsError) throw error;
    if (error?.name === 'AbortError') throw new DnsError(t('{provider} did not answer within {seconds} s.', { provider: provider.name, seconds: timeoutMs / 1000 }), 'timeout');
    throw new DnsError(t('Could not reach {provider} (offline, blocked by a firewall or an extension?).', { provider: provider.name }), 'network');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Query the first provider and fall back to the next one if it fails.
 * A DNS answer such as NXDOMAIN is a valid result, NOT a failure, so it does not
 * trigger the fallback: only timeouts, network and HTTP errors do.
 */
export async function lookup(name, type, options = {}) {
  const {
    fetchImpl = globalThis.fetch,
    timeoutMs = 5000,
    providers = PROVIDERS,
    now = () => performance.now(),
  } = options;
  const failures = [];
  for (const provider of providers) {
    try {
      const result = await queryProvider(provider, name, type, { fetchImpl, timeoutMs, now });
      return { ...result, name, type, failures };
    } catch (error) {
      failures.push(error);
    }
  }
  const error = new DnsError(failures.map((f) => f.message).join(' '), failures.at(-1)?.kind ?? 'network');
  error.failures = failures;
  throw error;
}
