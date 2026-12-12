// View: IPv6 helper.
import { InputError } from '../lib/ipv4.js';
import { t } from '../lib/i18n.js';
import { analyzeIPv6, expandIPv6, formatBigCount } from '../lib/ipv6.js';
import { badge, callout, exampleButtons, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['2001:db8:0:0:8:800:200c:417a/64', 'fe80::21a:2bff:fe3c:4d5e%eth0', '::ffff:192.0.2.33', 'ff02::1:ff00:1', 'fd12:3456:789a:1::/48', '::1'];

let ctx;
let input;
let prefixInput;

export const ipv6View = {
  id: 'ipv6',
  title: 'IPv6 helper',

  init(context) {
    ctx = context;
    input = $('ipv6-address');
    prefixInput = $('ipv6-prefix');
    wireForm($('ipv6-form'), [input, prefixInput], run);
    exampleButtons($('ipv6-examples'), EXAMPLES, (example) => {
      input.value = example;
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? EXAMPLES[0];
    prefixInput.value = params.get('p') ?? '64';
    run('load');
  },
};

function readPrefix(mode) {
  const text = prefixInput.value.trim();
  try {
    if (!/^\d{1,3}$/.test(text) || Number(text) > 128) throw new InputError(t('Prefix must be a number from 0 to 128.'));
    setFieldError(prefixInput, null);
    return Number(text);
  } catch (error) {
    reportInputError(prefixInput, error, mode);
    return null;
  }
}

function run(mode) {
  let info;
  try {
    info = analyzeIPv6(input.value);
  } catch (error) {
    if (reportInputError(input, error, mode)) {
      render($('ipv6-results'));
      $('ipv6-summary').textContent = '';
    }
    return;
  }
  setFieldError(input, null);

  // A /prefix typed in the address wins; otherwise the separate prefix field is used.
  const typedPrefix = info.prefix !== null;
  prefixInput.disabled = typedPrefix;
  if (!typedPrefix) {
    const prefix = readPrefix(mode);
    if (prefix === null) return;
    info = analyzeIPv6(input.value, prefix);
  }

  show(info);
  ctx.updateUrl({ q: input.value.trim(), p: typedPrefix ? undefined : prefixInput.value.trim() });
  if (mode !== 'load') ctx.remember(`${info.compressed}/${info.usedPrefix}`);
}
function show(info) {
  const p = info.usedPrefix;
  $('ipv6-summary').textContent = `${info.compressed} · ${t(info.type.name)} · ${t('network {network}', { network: `${info.networkCompressed}/${p}` })}`;

  const subnets64 = p <= 64 ? formatBigCount(1n << BigInt(64 - p)) : null;
  const noteFor = info.compressed !== stripZone(input.value).toLowerCase()
    ? t('Canonical form (RFC 5952): lowercase, no leading zeros, the longest run of zero groups as ::.')
    : t('Already in canonical form.');

  render($('ipv6-results'),
    p > 64 && p < 127 && info.type.name === 'Global unicast'
      && callout(t('LAN subnets in IPv6 are normally /64: SLAAC and many features expect a 64-bit interface ID.'), 'info'),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Compressed'), info.compressed, { note: noteFor, wide: true }),
      resultItem(t('Expanded'), info.expanded, { wide: true }),
      resultItem(t('Address type'), t(info.type.name), {
        copy: false, mono: false, wide: true,
        valueNode: h('span', {}, badge(info.type.range ?? t('unassigned'), 'special'), ' ', t(info.type.name),
          info.type.multicastScope ? ` (${t('{scope} scope', { scope: t(info.type.multicastScope) })})` : ''),
        note: t(info.type.description),
      }),
      resultItem(t('Prefix network'), `${info.networkCompressed}/${p}`),
      resultItem(t('Last address in prefix'), info.lastCompressed),
      resultItem(t('Addresses in prefix'), `2^${128 - p}`, {
        copy: false,
        note: t('{count} addresses', { count: formatBigCount(info.size) }),
      }),
      subnets64 && resultItem(t('/64 subnets in this prefix'), subnets64, { copy: false }),
      info.zone && resultItem(t('Zone ID'), `%${info.zone}`, { copy: false, note: t('Selects the interface for link-local addresses; it is local to this host.') }),
      info.embeddedIPv4 && resultItem(t('Embedded IPv4'), info.embeddedIPv4),
      info.eui64Mac && resultItem(t('MAC from EUI-64 interface ID'), info.eui64Mac, { note: t('The interface ID contains ff:fe, so it was probably built from this MAC (SLAAC).') }),
      resultItem(t('Reverse DNS name (PTR)'), info.reverse, { wide: true }),
    ),
    hexPanel(info.value, p),
  );
}

const stripZone = (text) => text.trim().replace(/%.*$/, '').replace(/\/.*$/, '');

/** Every hex digit is 4 bits: colour the network part, the host part and the digit split by the prefix. */
function hexPanel(value, prefix) {
  const digits = expandIPv6(value).replace(/:/g, '');
  const groups = [];
  for (let g = 0; g < 8; g += 1) {
    groups.push(h('span', { class: 'octet' }, [...digits.slice(g * 4, g * 4 + 4)].map((digit, i) => {
      const firstBit = (g * 4 + i) * 4;
      const cls = firstBit + 4 <= prefix ? 'net' : firstBit >= prefix ? 'host' : 'mixed';
      return h('span', { class: `bit hex ${cls}`, text: digit });
    })));
  }
  return h('section', { class: 'panel binary-panel' },
    h('div', { class: 'panel-title-row' },
      h('h2', { text: t('Network and interface parts') }),
      h('p', { class: 'legend' },
        h('span', { class: 'legend-swatch net' }), t('Prefix ({n} bits)', { n: prefix }),
        h('span', { class: 'legend-swatch host' }), t('Interface ID ({n} bits)', { n: 128 - prefix }))),
    h('div', { class: 'binary-rows' },
      h('div', { class: 'binary-row ipv6-row' },
        h('span', { class: 'binary-bits mono', attrs: { 'aria-label': t('Expanded address {address}, first {n} bits are the prefix', { address: expandIPv6(value), n: prefix }) } },
          h('span', { attrs: { 'aria-hidden': 'true' } }, groups)))),
    h('p', { class: 'hint', text: t('Each hex digit is 4 bits and each group is 16 bits. A digit drawn with a split colour is cut by the prefix.') }),
  );
}
