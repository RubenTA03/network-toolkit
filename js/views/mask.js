// View: prefix / subnet mask / wildcard converter with the full CIDR reference table.
import { describeMask, maskTable, parseMaskInput } from '../lib/masks.js';
import { t } from '../lib/i18n.js';
import { callout, exampleButtons, formatNumber, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['/26', '255.255.254.0', '0.0.0.63', '50 hosts', '/30'];

let ctx;
let input;

export const maskView = {
  id: 'mask',
  title: 'Mask converter',

  init(context) {
    ctx = context;
    input = $('mask-input');
    wireForm($('mask-form'), [input], run);
    exampleButtons($('mask-examples'), EXAMPLES.map((example) => ({ label: example === '50 hosts' ? t('50 hosts') : example, value: example })), (example) => {
      input.value = example.value;
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? '/24';
    run('load');
  },
};

function run(mode) {
  let parsed;
  try {
    parsed = parseMaskInput(input.value);
  } catch (error) {
    if (reportInputError(input, error, mode)) {
      render($('mask-results'));
      $('mask-summary').textContent = '';
      showTable(null);
    }
    return;
  }
  setFieldError(input, null);
  const info = describeMask(parsed.prefix);
  show(info, parsed);
  showTable(parsed.prefix);
  ctx.updateUrl({ q: input.value.trim() });
  if (mode !== 'load') ctx.remember(`${input.value.trim()} → ${info.cidr} · ${info.mask}`);
}

function relativeText({ count, fraction }) {
  if (count > 1) return t('{n} networks of size /24', { n: formatNumber(count) });
  if (fraction > 1) return t('1/{n} of a /24', { n: formatNumber(fraction) });
  return t('Exactly one /24');
}

function show(info, parsed) {
  $('mask-summary').textContent = parsed.kind === 'hosts'
    ? t('{hosts} hosts fit in a {cidr}: mask {mask}, {usable} usable addresses.', { hosts: formatNumber(parsed.hosts), cidr: info.cidr, mask: info.mask, usable: formatNumber(info.usable) })
    : t('{cidr} = mask {mask} = wildcard {wildcard}', { cidr: info.cidr, mask: info.mask, wildcard: info.wildcard });

  render($('mask-results'),
    parsed.kind === 'wildcard' && callout(t('Read as a wildcard mask (the inverse of a subnet mask), as used in Cisco ACLs and OSPF.'), 'info'),
    info.prefix >= 31 && callout(info.prefix === 31
      ? t('/31 has only 2 addresses and both are usable: it is meant for point-to-point links (RFC 3021).')
      : t('/32 is a single address: a host route, a loopback or a firewall rule for one machine.'), 'info'),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('CIDR prefix'), info.cidr),
      resultItem(t('Subnet mask'), info.mask),
      resultItem(t('Wildcard mask'), info.wildcard, { note: t('Inverse of the mask. Used in Cisco ACLs and OSPF.') }),
      resultItem(t('Mask in hexadecimal'), info.hex),
      resultItem(t('Mask in binary'), info.binary, { wide: true }),
      resultItem(t('Total addresses'), formatNumber(info.addresses)),
      resultItem(t('Usable hosts'), formatNumber(info.usable)),
      resultItem(t('Host bits'), String(info.hostBits), { copy: false, note: t('Bits left for hosts: 32 minus the prefix.') }),
      resultItem(t('Compared with a /24'), relativeText(info.relative), { copy: false, mono: false }),
    ),
  );
}

function showTable(currentPrefix) {
  const title = t('All IPv4 masks, /0 to /32');
  const header = [t('CIDR'), t('Subnet mask'), t('Wildcard mask'), t('Total addresses'), t('Usable hosts')];
  render($('mask-table'),
    h('h2', { class: 'section-title', text: title }),
    h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': title } },
      h('table', { class: 'data-table mask-table' },
        h('thead', {}, h('tr', {}, header.map((col) => h('th', { attrs: { scope: 'col' }, text: col })))),
        h('tbody', {}, maskTable().map((row) =>
          h('tr', { class: row.prefix === currentPrefix ? 'current-row' : '', attrs: { 'aria-current': row.prefix === currentPrefix ? 'true' : null } },
            h('th', { attrs: { scope: 'row' } }, h('a', { class: 'mono', attrs: { href: `#/mask?q=${encodeURIComponent(row.cidr)}` }, text: row.cidr })),
            h('td', { class: 'mono', text: row.mask }),
            h('td', { class: 'mono', text: row.wildcard }),
            h('td', { class: 'mono num', text: formatNumber(row.addresses) }),
            h('td', { class: 'mono num', text: formatNumber(row.usable) })))))));
}
