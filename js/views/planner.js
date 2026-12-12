// View: subnet splitter (equal subnets) and VLSM planner (subnets sized by host count).
import { InputError, formatIPv4, parseCidr, parsePrefix, prefixToMask } from '../lib/ipv4.js';
import { t, plural } from '../lib/i18n.js';
import { parseRequirements, planVlsm, splitNetwork, splitToCsv, vlsmPlanToCsv } from '../lib/planner.js';
import { actionButton, callout, copyButton, debounce, downloadText, exampleButtons, formatNumber, h, render, setFieldError } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
// The subnet names are sample data; they follow the language, the host counts do not.
const requirementsText = (rows) => rows.map(([name, hosts]) => `${name}, ${hosts}`).join('\n');
const DEFAULT_REQUIREMENTS = requirementsText([[t('Sales'), 100], [t('IT'), 50], [t('Management'), 20], [t('Printers'), 10], [t('WAN link'), 2]]);
const EXAMPLES = [
  { label: t('Office /24 (VLSM)'), network: '192.168.1.0/24', mode: 'vlsm', req: DEFAULT_REQUIREMENTS },
  { label: t('Campus /22 (VLSM)'), network: '10.20.0.0/22', mode: 'vlsm', req: requirementsText([[t('Students Wi-Fi'), 500], [t('Staff'), 120], [t('Labs'), 60], [t('Servers'), 25], [t('Cameras'), 30], [t('Link R1-R2'), 2], [t('Link R2-R3'), 2]]) },
  { label: t('/24 into 4 equal'), network: '192.168.10.0/24', mode: 'equal', by: 'count', n: '4' },
  { label: t('/30 into /31 links'), network: '10.255.0.0/29', mode: 'equal', by: 'prefix', n: '31' },
];
// Categorical colours for the address-space map, defined in CSS (--map-1 ... --map-8).
const MAP_COLOURS = 8;

let ctx;
let lastCsv = '';

export const plannerView = {
  id: 'planner',
  title: t('Subnet & VLSM planner'),

  init(context) {
    ctx = context;
    const live = debounce(() => run('live'), 250);
    for (const id of ['planner-network', 'planner-count', 'planner-req']) {
      $(id).addEventListener('input', live);
      $(id).addEventListener('change', () => run('commit'));
    }
    $('planner-split-by').addEventListener('change', () => {
      syncSplitBy();
      run('commit');
    });
    for (const radio of document.querySelectorAll('input[name="planner-mode"]')) {
      radio.addEventListener('change', () => {
        syncMode();
        run('commit');
      });
    }
    $('planner-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run('commit');
    });
    exampleButtons($('planner-examples'), EXAMPLES, (example) => {
      fill(example);
      run('commit');
    });
  },

  load(params) {
    fill({
      network: params.get('net') ?? '192.168.1.0/24',
      mode: params.get('mode') === 'equal' ? 'equal' : 'vlsm',
      req: params.get('req') ?? DEFAULT_REQUIREMENTS,
      by: params.get('by') === 'prefix' ? 'prefix' : 'count',
      n: params.get('n') ?? '4',
    });
    run('load');
  },
};

function fill({ network, mode, req, by = 'count', n = '4' }) {
  $('planner-network').value = network;
  document.querySelector(`input[name="planner-mode"][value="${mode}"]`).checked = true;
  if (req !== undefined) $('planner-req').value = req;
  $('planner-split-by').value = by;
  $('planner-count').value = n;
  syncMode();
  syncSplitBy();
}

const currentMode = () => document.querySelector('input[name="planner-mode"]:checked').value;

function syncMode() {
  const equal = currentMode() === 'equal';
  $('planner-equal-fields').hidden = !equal;
  $('planner-vlsm-fields').hidden = equal;
}

function syncSplitBy() {
  $('planner-count-label').textContent = $('planner-split-by').value === 'prefix' ? t('New prefix length') : t('Number of subnets');
}

/** Validate one field; returns the value or null after showing the error when appropriate. */
function readField(el, parse, mode) {
  try {
    const value = parse(el.value);
    setFieldError(el, null);
    return value;
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    if (mode !== 'live' || el.getAttribute('aria-invalid') === 'true') setFieldError(el, error.message);
    return null;
  }
}

function run(mode) {
  const plannerMode = currentMode();
  const parent = readField($('planner-network'), (v) => parseCidr(v), mode);
  if (!parent) return clearResults(mode);

  if (plannerMode === 'equal') {
    const by = $('planner-split-by').value;
    const split = readField($('planner-count'), (v) => {
      const text = v.trim();
      if (by === 'prefix') return splitNetwork(parent.address, parent.prefix, { newPrefix: parsePrefix(text) });
      if (!/^\d+$/.test(text)) throw new InputError(t('Enter how many subnets you need, e.g. 4.'));
      return splitNetwork(parent.address, parent.prefix, { count: Number(text) });
    }, mode);
    if (!split) return clearResults(mode);
    showSplit(split);
    const params = { net: cidrOf(parent), mode: 'equal', by, n: $('planner-count').value.trim() };
    ctx.updateUrl(params);
    if (mode !== 'load') ctx.remember(by === 'prefix' ? `${params.net} → /${params.n}` : t('{net} → {count} subnets', { net: params.net, count: params.n }));
  } else {
    const reqs = readField($('planner-req'), parseRequirements, mode);
    if (!reqs) return clearResults(mode);
    const plan = planVlsm(parent.address, parent.prefix, reqs);
    showPlan(plan);
    const params = { net: cidrOf(parent), mode: 'vlsm', req: $('planner-req').value.trim() };
    ctx.updateUrl(params);
    if (mode !== 'load') ctx.remember(t('{net} VLSM, {count} subnets', { net: params.net, count: reqs.length }));
  }
}

const cidrOf = ({ address, prefix }) => `${formatIPv4(address)}/${prefix}`;

function clearResults(mode) {
  if (mode === 'live') return;
  render($('planner-results'));
  $('planner-summary').textContent = '';
}

function showSplit(split) {
  const ip = formatIPv4;
  const rounded = split.requested !== split.total
    ? callout(t('{requested} is not a power of two, so the network is split into {total} subnets ({bits} bits borrowed). Leave the extra ones as spare.', { requested: split.requested, total: split.total, bits: split.borrowedBits }))
    : null;
  $('planner-summary').textContent = t('{cidr} → {total} × /{prefix} · {hosts} usable hosts each · mask {mask}', {
    cidr: split.parent.cidr,
    total: formatNumber(split.total),
    prefix: split.newPrefix,
    hosts: formatNumber(split.subnets[0].usableHosts),
    mask: ip(prefixToMask(split.newPrefix)),
  });

  lastCsv = splitToCsv(split);
  const rows = split.subnets.map((s) => [
    s.index, s.cidr, ip(s.firstHost), ip(s.lastHost), s.broadcast === null ? '—' : ip(s.broadcast), formatNumber(s.usableHosts),
  ]);

  const segments = split.total <= 64
    ? split.subnets.map((s, i) => ({ label: s.cidr, size: s.size, colour: i % MAP_COLOURS }))
    : null;

  render($('planner-results'),
    rounded,
    split.truncated && callout(t('Showing the first {shown} of {total} subnets. The CSV contains the same rows.', { shown: formatNumber(split.subnets.length), total: formatNumber(split.total) })),
    segments && spaceMap(segments, split.parent),
    tablePanel(t('Subnets'), ['#', t('Network'), t('First host'), t('Last host'), t('Broadcast'), t('Usable')], rows, `subnets-${split.parent.cidr}`),
  );
}

function showPlan(plan) {
  const ip = formatIPv4;
  const pct = (n) => `${Math.round(n * 1000) / 10}%`;
  const summaryParams = {
    cidr: plan.parent.cidr,
    placed: plan.allocations.length,
    free: formatNumber(plan.freeAddresses),
    total: formatNumber(plan.totalAddresses),
    unplaced: plan.unallocated.length,
  };
  $('planner-summary').textContent = plan.unallocated.length
    ? t('{cidr}: {placed} subnets placed, {free} of {total} addresses left free · {unplaced} did not fit', summaryParams)
    : t('{cidr}: {placed} subnets placed, {free} of {total} addresses left free', summaryParams);

  lastCsv = vlsmPlanToCsv(plan);
  const rows = plan.allocations.map((a) => [
    a.name,
    formatNumber(a.hostsRequested),
    a.cidr,
    ip(prefixToMask(a.prefix)),
    `${ip(a.firstHost)} – ${ip(a.lastHost)}`,
    ip(a.broadcast),
    formatNumber(a.usableHosts),
    formatNumber(a.unusedHosts),
  ]);

  const segments = [
    ...plan.allocations.map((a, i) => ({ label: `${a.name} ${a.cidr}`, size: a.size, colour: i % MAP_COLOURS })),
    ...plan.free.map((f) => ({ label: t('Free {cidr}', { cidr: f.cidr }), size: 2 ** (32 - f.prefix), free: true })),
  ];

  render($('planner-results'),
    plan.unallocated.length > 0 && callout(
      t('Not enough space for: {list}. Use a bigger network or fewer hosts.', {
        list: plan.unallocated.map((u) => t('{name} ({hosts} hosts needs a /{prefix})', { name: u.name, hosts: formatNumber(u.hosts), prefix: u.prefix })).join(', '),
      }),
      'error'),
    spaceMap(segments, plan.parent),
    tablePanel(t('Allocated subnets (largest first)'), [t('Name'), t('Hosts needed'), t('Network'), t('Mask'), t('Usable range'), t('Broadcast'), t('Usable'), t('Spare')], rows, `vlsm-${plan.parent.cidr}`),
    plan.free.length > 0 && h('section', { class: 'panel' },
      h('div', { class: 'panel-title-row' },
        h('h2', { text: t('Free space left') }),
        copyButton(() => plan.free.map((f) => f.cidr).join('\n'), t('free blocks'))),
      h('ul', { class: 'chip-list mono' }, plan.free.map((f) => h('li', { text: `${f.cidr} (${formatNumber(2 ** (32 - f.prefix))})` }))),
    ),
    h('p', { class: 'hint', text: t('Efficiency: {pct} of the allocated addresses are needed by hosts; the rest is network, broadcast and rounding to powers of two.', { pct: pct(plan.efficiency) }) }),
  );
}

/** Horizontal bar where each block's width is proportional to its number of addresses. */
function spaceMap(segments, parent) {
  const total = parent.size;
  return h('section', { class: 'panel', attrs: { 'aria-labelledby': 'map-title' } },
    h('div', { class: 'panel-title-row' },
      h('h2', { id: 'map-title', text: t('Address space map') }),
      h('p', { class: 'legend' }, h('span', { class: 'legend-swatch free' }), t('Free'))),
    // The table below has the same data in an accessible form; the bar is a visual aid.
    h('div', { class: 'space-map', attrs: { role: 'img', 'aria-label': t('Map of {cidr}: {blocks}', { cidr: parent.cidr, blocks: segments.map((s) => s.label).join(', ') }) } },
      segments.map((s) => {
        const share = s.size / total;
        const segment = h('div', {
          class: `space-segment${s.free ? ' free' : ` map-${s.colour + 1}`}`,
          attrs: { title: t('{label} · {size} addresses', { label: s.label, size: formatNumber(s.size) }) },
        }, share >= 0.08 ? h('span', { text: s.label }) : null);
        // Set through CSSOM, not a style="" attribute, so the CSP can block inline styles.
        segment.style.flexGrow = String(share);
        return segment;
      })),
    h('div', { class: 'space-scale mono' },
      h('span', { text: formatIPv4(parent.network) }),
      h('span', { text: formatIPv4(parent.network + total - 1) })),
  );
}

function tablePanel(title, header, rows, filenameBase) {
  const csvName = `${filenameBase.replace(/[^\w.-]+/g, '_')}.csv`;
  return h('section', { class: 'panel table-panel' },
    h('div', { class: 'panel-title-row' },
      h('h2', { text: title }),
      h('div', { class: 'button-row' },
        copyButton(() => lastCsv, t('table as CSV')),
        actionButton(t('Export CSV'), 'download', () => downloadText(csvName, lastCsv, 'text/csv')))),
    h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': title } },
      h('table', { class: 'data-table' },
        h('thead', {}, h('tr', {}, header.map((col) => h('th', { attrs: { scope: 'col' }, text: col })))),
        h('tbody', {}, rows.map((row) => h('tr', {}, row.map((cell) => h('td', { text: cell }))))),
      )),
  );
}
