// View: DNS lookup over HTTPS.
import { t, plural } from '../lib/i18n.js';
import { DnsError, PROVIDERS, QUERY_TYPES, formatTtl, lookup, prepareQuery } from '../lib/dns.js';
import { badge, callout, copyButton, exampleButtons, formatNumber, h, render, reportInputError, setFieldError } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const ALL = 'ALL';
const EXAMPLES = [
  { label: t('example.com (all)'), name: 'example.com', type: ALL },
  { label: t('MX of gmail.com'), name: 'gmail.com', type: 'MX' },
  { label: t('TXT of google.com'), name: 'google.com', type: 'TXT' },
  { label: t('PTR of 1.1.1.1'), name: '1.1.1.1', type: 'A' },
  { label: 'NXDOMAIN', name: 'this-name-does-not-exist.example', type: 'A' },
];

let ctx;
let input;
let typeSelect;
let providerSelect;
// Each lookup gets a number; answers from an older lookup that arrive late are ignored.
let lookupId = 0;

export const dnsView = {
  id: 'dns',
  title: 'DNS lookup',

  init(context) {
    ctx = context;
    input = $('dns-name');
    typeSelect = $('dns-type');
    providerSelect = $('dns-provider');
    render(typeSelect,
      QUERY_TYPES.map((type) => h('option', { attrs: { value: type }, text: type })),
      h('option', { attrs: { value: ALL }, text: t('All types') }));

    // No live lookups while typing: each query is a network request to a third party.
    $('dns-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run(true);
    });
    input.addEventListener('input', () => {
      if (input.getAttribute('aria-invalid') === 'true') validate('live');
    });
    exampleButtons($('dns-examples'), EXAMPLES, (example) => {
      input.value = example.name;
      typeSelect.value = example.type;
      run(true);
    });
  },

  load(params) {
    input.value = params.get('name') ?? '';
    typeSelect.value = QUERY_TYPES.includes(params.get('type')) || params.get('type') === ALL ? params.get('type') : 'A';
    providerSelect.value = ['auto', 'cloudflare', 'google'].includes(params.get('via')) ? params.get('via') : 'auto';
    // Only query automatically when the URL carries a name (a shared link).
    if (input.value) run(false);
    else {
      render($('dns-results'), callout(t('Enter a domain and press Look up. Tip: choose "All types" to see every common record at once.')));
      $('dns-summary').textContent = '';
    }
  },
};

/** Check the input; returns the prepared query (or a list for "All types"). */
function validate(mode) {
  const type = typeSelect.value;
  try {
    const types = type === ALL ? QUERY_TYPES : [type];
    const queries = types.map((recordType) => prepareQuery(input.value, recordType));
    setFieldError(input, null);
    // A reverse lookup is always a single PTR query, whatever type was chosen.
    return queries[0].type === 'PTR' ? [queries[0]] : queries;
  } catch (error) {
    reportInputError(input, error, mode);
    return null;
  }
}

function providersFor(choice) {
  if (choice === 'cloudflare') return [PROVIDERS[0]];
  if (choice === 'google') return [PROVIDERS[1]];
  return PROVIDERS;
}

async function run(save) {
  const queries = validate('commit');
  if (!queries) {
    render($('dns-results'));
    $('dns-summary').textContent = '';
    return;
  }
  const id = ++lookupId;
  const results = $('dns-results');
  const button = $('dns-submit');
  const { name, reverseOf } = queries[0];

  ctx.updateUrl({ name: input.value.trim(), type: typeSelect.value, via: providerSelect.value === 'auto' ? undefined : providerSelect.value });
  if (save) ctx.remember(`${reverseOf ? `PTR ${reverseOf}` : `${typeSelect.value === ALL ? 'All' : typeSelect.value} ${name}`}`);

  results.setAttribute('aria-busy', 'true');
  button.disabled = true;
  button.textContent = t('Looking up…');
  render(results, h('p', { class: 'loading', text: queries.length === 1
    ? t('Querying {type} for {name}…', { type: queries[0].type, name })
    : t('Querying {n} record types for {name}…', { n: queries.length, name }) }));
  $('dns-summary').textContent = t('Looking up {name}…', { name });

  // "All types" runs the queries in parallel; allSettled keeps the ones that worked
  // even if one type fails.
  const providers = providersFor(providerSelect.value);
  const settled = await Promise.allSettled(queries.map((q) => lookup(q.name, q.type, { providers })));
  if (id !== lookupId) return; // a newer lookup started meanwhile

  results.setAttribute('aria-busy', 'false');
  button.disabled = false;
  button.textContent = t('Look up');
  showResults(queries, settled);
}

function showResults(queries, settled) {
  const { name, reverseOf } = queries[0];
  const ok = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value);
  const failed = settled.filter((s) => s.status === 'rejected').map((s) => s.reason);
  const first = ok[0];

  if (!first) {
    const reason = failed[0];
    $('dns-summary').textContent = t('Lookup failed for {name}.', { name });
    render($('dns-results'), callout(
      reason instanceof DnsError
        ? (reason.kind === 'timeout'
          ? t('Timeout: {message}', { message: reason.message })
          : t('Could not complete the lookup: {message}', { message: reason.message }))
        : t('Unexpected error while querying DNS.'),
      'error'));
    return;
  }

  if (first.status.name === 'NXDOMAIN') {
    $('dns-summary').textContent = t('{name} does not exist (NXDOMAIN).', { name });
    render($('dns-results'),
      callout(t('NXDOMAIN: {meaning}', { meaning: t(first.status.meaning) }), 'error'),
      soaHint(first),
      meta(first));
    return;
  }

  const totalRecords = ok.reduce((sum, r) => sum + r.answers.length, 0);
  $('dns-summary').textContent = reverseOf
    ? plural(totalRecords, 'Reverse lookup for {address}: {n} record.', 'Reverse lookup for {address}: {n} records.', { address: reverseOf })
    : summaryFor(name, totalRecords, ok.length);

  render($('dns-results'),
    reverseOf && callout(t('An IP address was entered, so this is a reverse lookup: PTR record of {name}.', { name })),
    queries.length > 1 && h('p', { class: 'hint' }, t('Queried {n} record types in parallel via {provider}.', { n: queries.length, provider: first.provider.name })),
    settled.map((s, i) => (s.status === 'fulfilled' ? answerCard(s.value) : failedCard(queries[i], s.reason))),
  );
}

/** Singular and plural of both counts, written as whole sentences so they translate well. */
function summaryFor(name, records, queries) {
  const params = { name, n: records, queries };
  if (records === 1) return queries === 1 ? t('{name}: {n} record found across {queries} query.', params) : t('{name}: {n} record found across {queries} queries.', params);
  return queries === 1 ? t('{name}: {n} records found across {queries} query.', params) : t('{name}: {n} records found across {queries} queries.', params);
}

function meta(result) {
  return h('p', { class: 'dns-meta' },
    badge(result.status.name, result.status.code === 0 ? 'ok' : 'danger'),
    ` ${t('{ms} ms via {provider}', { ms: result.elapsedMs, provider: result.provider.name })}`,
    result.dnssecValidated ? ' · ' : null,
    result.dnssecValidated ? badge(t('DNSSEC validated'), 'ok') : null,
    result.failures.length > 0 ? ` · ${t('fallback used ({message})', { message: result.failures[0].message })}` : null);
}

/** The SOA in the authority section tells how long resolvers cache the negative answer. */
function soaHint(result) {
  const soa = result.authority.find((r) => r.type === 'SOA');
  if (!soa) return null;
  const zone = soa.name && soa.name !== '.' ? t('The zone {zone}', { zone: soa.name }) : t('The root zone');
  return h('p', { class: 'hint', text: t('{zone} answered. Resolvers cache this negative answer for up to {ttl}.', { zone, ttl: formatTtl(Number(soa.fields?.minimum ?? soa.ttl)) }) });
}

function answerCard(result) {
  // Resolvers return MX records in any order; mail servers try the lowest priority first.
  const records = result.type === 'MX'
    ? [...result.answers].sort((a, b) => Number(a.fields?.priority ?? 0) - Number(b.fields?.priority ?? 0))
    : result.answers;
  const title = result.type === 'PTR' ? t('PTR (reverse)') : result.type;
  return h('section', { class: 'panel dns-card' },
    h('div', { class: 'panel-title-row' },
      h('h2', {}, h('span', { class: 'record-type', text: title }), ` ${plural(records.length, '{n} record', '{n} records')}`),
      meta(result)),
    records.length === 0
      ? h('p', { class: 'muted', text: emptyText(result) })
      : h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': t('{type} records', { type: title }) } },
        h('table', { class: 'data-table dns-table' },
          h('thead', {}, h('tr', {},
            h('th', { attrs: { scope: 'col' }, text: t('Name') }),
            h('th', { attrs: { scope: 'col' }, text: t('Type') }),
            h('th', { attrs: { scope: 'col' }, text: t('TTL') }),
            h('th', { attrs: { scope: 'col' }, text: t('Data') }),
            h('th', { attrs: { scope: 'col' } }, h('span', { class: 'sr-only', text: t('Copy') })))),
          h('tbody', {}, records.map((r) => h('tr', {},
            h('td', { class: 'mono', text: r.name }),
            h('td', {}, h('span', { class: 'record-type small', text: r.type })),
            h('td', { class: 'mono nowrap', attrs: { title: t('{n} seconds', { n: formatNumber(r.ttl) }) }, text: formatTtl(r.ttl) }),
            h('td', { class: 'mono data-cell' }, recordData(r)),
            h('td', {}, copyButton(r.text, t('{type} record data', { type: r.type })))))),
        )),
    result.truncated && callout(t('The answer was truncated (TC flag).'), 'warning'),
  );
}

function emptyText(result) {
  if (result.status.code !== 0) return `${result.status.name}: ${t(result.status.meaning)}`;
  return t('No {type} records. The name exists but has no records of this type.', { type: result.type });
}

/** Labelled fields for MX, SOA and CAA; plain text for the rest. */
function recordData(record) {
  const f = record.fields;
  if (record.type === 'MX' && f) return [h('span', { class: 'muted', text: `${t('priority {n}', { n: f.priority })} ` }), f.exchange];
  if (record.type === 'SOA' && f) {
    return h('dl', { class: 'soa-fields' }, Object.entries(f).map(([key, value]) => h('div', {},
      h('dt', { text: key }),
      h('dd', { text: ['refresh', 'retry', 'expire', 'minimum'].includes(key) ? `${value} (${formatTtl(Number(value))})` : value }))));
  }
  if (record.type === 'CAA' && f) return [h('span', { class: 'muted', text: `${f.tag} ` }), f.value];
  return record.text;
}

function failedCard(query, error) {
  return h('section', { class: 'panel dns-card' },
    h('h2', {}, h('span', { class: 'record-type', text: query.type }), ` ${t('failed')}`),
    callout(error?.message ?? t('Unexpected error.'), 'error'));
}
