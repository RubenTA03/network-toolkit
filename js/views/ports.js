// View: searchable ports and protocols reference.
import { CATEGORIES, PORTS } from '../lib/ports-data.js';
import { filterPorts, portRange } from '../lib/ports.js';
import { getLanguage, plural, t } from '../lib/i18n.js';
import { callout, debounce, h, render } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);

let ctx;
const controls = {};

export const portsView = {
  id: 'ports',
  title: 'Ports & protocols',

  init(context) {
    ctx = context;
    controls.query = $('ports-search');
    controls.protocol = $('ports-protocol');
    controls.category = $('ports-category');
    controls.security = $('ports-security');
    for (const name of CATEGORIES) controls.category.append(h('option', { attrs: { value: name }, text: t(name) }));

    const live = debounce(() => run(false), 120);
    controls.query.addEventListener('input', live);
    controls.query.addEventListener('change', () => run(true));
    for (const el of [controls.protocol, controls.category, controls.security]) el.addEventListener('change', () => run(false));
    $('ports-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run(true);
    });
  },

  load(params) {
    controls.query.value = params.get('q') ?? '';
    controls.protocol.value = ['TCP', 'UDP'].includes(params.get('proto')) ? params.get('proto') : 'all';
    controls.category.value = CATEGORIES.includes(params.get('cat')) ? params.get('cat') : 'all';
    controls.security.checked = params.get('sec') === '1';
    run(false);
  },
};

function run(save) {
  const filters = {
    query: controls.query.value,
    protocol: controls.protocol.value,
    category: controls.category.value,
    securityOnly: controls.security.checked,
  };
  const rows = filterPorts(filters, searchablePorts()).map((entry) => entry.ref);
  show(rows, filters);
  ctx.updateUrl({
    q: filters.query.trim(),
    proto: filters.protocol === 'all' ? undefined : filters.protocol,
    cat: filters.category === 'all' ? undefined : filters.category,
    sec: filters.securityOnly ? '1' : undefined,
  });
  if (save && filters.query.trim()) ctx.remember(`Ports: ${filters.query.trim()}`);
}

let localised;
/**
 * The search box looks in the text that is shown. In Spanish, every entry also keeps its
 * English text and category so both languages find it; the original entry is in `ref`.
 * In English the entries are used as they are.
 */
function searchablePorts() {
  if (localised) return localised;
  const spanish = getLanguage() !== 'en';
  localised = PORTS.map((port) => ({
    ...port,
    ref: port,
    description: spanish ? `${t(port.description)} ${port.description} ${t(port.category)}` : port.description,
    security: port.security && spanish ? `${t(port.security)} ${port.security}` : port.security,
  }));
  return localised;
}

function show(rows, filters) {
  $('ports-summary').textContent = rows.length === PORTS.length
    ? plural(PORTS.length, '{n} port', '{n} ports')
    : t('{n} of {total} ports match', { n: rows.length, total: PORTS.length });

  const number = filters.query.trim();
  const unknownPort = rows.length === 0 && /^\d+$/.test(number) ? portRange(Number(number)) : null;

  render($('ports-results'),
    unknownPort && callout(t('Port {port} is not in this reference. It is in the {range} range ({description})', { port: number, range: t(unknownPort.name), description: t(unknownPort.description) })),
    /^\d+$/.test(number) && Number(number) > 65535 && callout(t('Ports go from 0 to 65535: the port field in TCP and UDP headers is 16 bits.'), 'warning'),
    rows.length === 0 && !unknownPort && h('p', { class: 'muted', text: t('No ports match these filters.') }),
    rows.length > 0 && h('div', { class: 'table-wrap panel flush', attrs: { tabindex: '0', role: 'region', 'aria-label': t('Ports table') } },
      h('table', { class: 'data-table ports-table' },
        h('caption', { class: 'sr-only', text: t('Well-known ports with protocol, service, description and security notes') }),
        h('thead', {}, h('tr', {},
          [t('Port'), t('Protocol'), t('Service'), t('What it is for')].map((col) => h('th', { attrs: { scope: 'col' }, text: col })))),
        h('tbody', {}, rows.map((p) => h('tr', {},
          h('td', { class: 'mono port-cell', text: String(p.port) }),
          h('td', {}, p.protocols.split('/').map((proto) => h('span', { class: `proto proto-${proto.toLowerCase()}`, text: proto }))),
          h('th', { attrs: { scope: 'row' }, class: 'service-cell' }, p.service, h('span', { class: 'category', text: t(p.category) })),
          h('td', {},
            t(p.description),
            p.security && h('p', { class: 'security-note' }, h('strong', { text: t('Security: ') }), t(p.security))),
        ))),
      )),
    h('p', { class: 'hint', text: t('Ranges (IANA): 0-1023 well-known, 1024-49151 registered, 49152-65535 dynamic. A port is only a convention: any service can listen on any port.') }),
  );
}
