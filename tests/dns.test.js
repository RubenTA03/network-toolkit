import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import {
  DnsError,
  PROVIDERS,
  buildQueryUrl,
  formatRecordData,
  formatTtl,
  lookup,
  normalizeDomain,
  parseDohResponse,
  prepareQuery,
} from '../js/lib/dns.js';

const sampleAnswer = {
  Status: 0, TC: false, RD: true, RA: true, AD: true, CD: false,
  Question: [{ name: 'example.com', type: 1 }],
  Answer: [{ name: 'example.com', type: 1, TTL: 300, data: '93.184.215.14' }],
};

/** Fake fetch: answers from a list of handlers, one per call. */
function fakeFetch(...handlers) {
  const calls = [];
  const fn = async (url, options) => {
    calls.push({ url, options });
    const handler = handlers[calls.length - 1];
    return handler(url, options);
  };
  fn.calls = calls;
  return fn;
}
const okJson = (json) => async () => ({ ok: true, status: 200, json: async () => json });

test('normalizeDomain cleans URLs and validates labels', () => {
  assert.equal(normalizeDomain(' Example.COM. '), 'example.com');
  assert.equal(normalizeDomain('https://www.example.com:8443/path?q=1'), 'www.example.com');
  assert.equal(normalizeDomain('_dmarc.example.com'), '_dmarc.example.com');
  assert.equal(normalizeDomain('españa.es'), 'xn--espaa-rta.es');
  for (const bad of ['', 'exa mple.com', '-bad.com', 'bad-.com', 'a..b', `${'a'.repeat(64)}.com`, `${'a.'.repeat(127)}com`]) {
    assert.throws(() => normalizeDomain(bad), InputError, bad);
  }
});

test('prepareQuery turns IP addresses into PTR queries', () => {
  assert.deepEqual(prepareQuery('8.8.8.8', 'A'), { name: '8.8.8.8.in-addr.arpa', type: 'PTR', reverseOf: '8.8.8.8' });
  assert.equal(prepareQuery('2001:4860:4860::8888', 'A').type, 'PTR');
  assert.deepEqual(prepareQuery('example.com', 'MX'), { name: 'example.com', type: 'MX', reverseOf: null });
  assert.throws(() => prepareQuery('example.com', 'XYZ'), InputError);
});

test('buildQueryUrl encodes name and type', () => {
  assert.equal(buildQueryUrl(PROVIDERS[0], 'example.com', 'AAAA'), 'https://cloudflare-dns.com/dns-query?name=example.com&type=AAAA');
  assert.equal(buildQueryUrl(PROVIDERS[1], 'example.com', 'MX'), 'https://dns.google/resolve?name=example.com&type=MX');
});

test('formatRecordData splits MX, SOA, CAA and unquotes TXT', () => {
  assert.deepEqual(formatRecordData('MX', '10 mail.example.com.').fields, { priority: '10', exchange: 'mail.example.com.' });
  const soa = formatRecordData('SOA', 'ns.icann.org. noc.dns.icann.org. 2024081457 7200 3600 1209600 3600').fields;
  assert.equal(soa.serial, '2024081457');
  assert.equal(soa.minimum, '3600');
  assert.deepEqual(formatRecordData('CAA', '0 issue "letsencrypt.org"').fields, { flags: '0', tag: 'issue', value: 'letsencrypt.org' });
  assert.equal(formatRecordData('TXT', '"v=spf1 -all"').text, 'v=spf1 -all');
  assert.equal(formatRecordData('TXT', '"part one " "part two"').text, 'part one part two');
  assert.equal(formatRecordData('TXT', '"say \\"hi\\""').text, 'say "hi"');
});

test('parseDohResponse maps status, flags and records', () => {
  const r = parseDohResponse(sampleAnswer);
  assert.equal(r.status.name, 'NOERROR');
  assert.equal(r.dnssecValidated, true);
  assert.deepEqual(r.answers[0], { name: 'example.com', type: 'A', ttl: 300, text: '93.184.215.14', fields: null });
  const nx = parseDohResponse({ Status: 3, Authority: [{ name: 'com.', type: 6, TTL: 900, data: 'a b 1 2 3 4 5' }] });
  assert.equal(nx.status.name, 'NXDOMAIN');
  assert.equal(nx.answers.length, 0);
  assert.equal(nx.authority[0].type, 'SOA');
  assert.equal(parseDohResponse({ Status: 0, Answer: [{ name: 'x', type: 999, TTL: 1, data: '' }] }).answers[0].type, 'TYPE999');
  assert.throws(() => parseDohResponse({}), /unexpected/);
});

test('formatTtl', () => {
  assert.equal(formatTtl(0), '0s');
  assert.equal(formatTtl(90), '1m 30s');
  assert.equal(formatTtl(3600), '1h');
  assert.equal(formatTtl(90061), '1d 1h 1m 1s');
});

test('lookup uses the first provider and sends the dns-json accept header', async () => {
  let t = 0;
  const fetchImpl = fakeFetch(okJson(sampleAnswer));
  const result = await lookup('example.com', 'A', { fetchImpl, now: () => (t += 25) });
  assert.equal(result.provider.id, 'cloudflare');
  assert.equal(result.elapsedMs, 25);
  assert.equal(result.answers[0].text, '93.184.215.14');
  assert.equal(fetchImpl.calls[0].options.headers.accept, 'application/dns-json');
});

test('lookup falls back to Google when Cloudflare fails', async () => {
  const fetchImpl = fakeFetch(
    async () => { throw new TypeError('Failed to fetch'); },
    okJson(sampleAnswer),
  );
  const result = await lookup('example.com', 'A', { fetchImpl });
  assert.equal(result.provider.id, 'google');
  assert.equal(result.failures.length, 1);
  assert.equal(result.failures[0].kind, 'network');
});

test('lookup does NOT fall back on NXDOMAIN: it is a valid answer', async () => {
  const fetchImpl = fakeFetch(okJson({ Status: 3 }));
  const result = await lookup('nope.invalid', 'A', { fetchImpl });
  assert.equal(result.status.name, 'NXDOMAIN');
  assert.equal(fetchImpl.calls.length, 1);
});

test('lookup reports HTTP errors and timeouts when every provider fails', async () => {
  const httpError = async () => ({ ok: false, status: 503, json: async () => ({}) });
  // Never resolves until aborted, like a server that does not answer.
  const hang = (url, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  });
  await assert.rejects(
    lookup('example.com', 'A', { fetchImpl: fakeFetch(httpError, hang), timeoutMs: 20 }),
    (error) => error instanceof DnsError && error.kind === 'timeout' && /HTTP 503/.test(error.message) && error.failures.length === 2,
  );
});

test('lookup reports invalid JSON as a format error', async () => {
  const badJson = async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('x'); } });
  await assert.rejects(
    lookup('example.com', 'A', { fetchImpl: fakeFetch(badJson), providers: [PROVIDERS[0]] }),
    (error) => error.kind === 'format',
  );
});
