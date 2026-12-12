// View: divide an IPv6 network into equal subnets and browse them by number.
import { compressIPv6, formatBigCount } from '../lib/ipv6.js';
import { PAGE_SIZE, listSubnets, parseNewPrefix, parseSubnetIndex, planSplit6 } from '../lib/ipv6-subnets.js';
import { t } from '../lib/i18n.js';
import { actionButton, callout, copyButton, exampleButtons, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = [
  { label: '2001:db8:abcd::/48 → /64', net: '2001:db8:abcd::/48', prefix: '64' },
  { label: '2001:db8::/32 → /48', net: '2001:db8::/32', prefix: '48' },
  { label: 'fd12:3456:789a::/48 → /56', net: 'fd12:3456:789a::/48', prefix: '56' },
  { label: '2001:db8:0:10::/60 → /64', net: '2001:db8:0:10::/60', prefix: '64' },
];

let ctx;
let net;
let prefix;
let start;

export const subnets6View = {
  id: 'subnets6',
  title: 'IPv6 subnets',

  init(context) {
    ctx = context;
    net = $('subnets6-net');
    prefix = $('subnets6-prefix');
    start = $('subnets6-start');
    wireForm($('subnets6-form'), [net, prefix, start], run);
    exampleButtons($('subnets6-examples'), EXAMPLES, (example) => {
      net.value = example.net;
      prefix.value = example.prefix;
      start.value = '';
      run('commit');
    });
  },

  load(params) {
    net.value = params.get('net') ?? EXAMPLES[0].net;
    prefix.value = params.get('new') ?? EXAMPLES[0].prefix;
    start.value = params.get('from') ?? '';
    run('load');
  },
};

function clear() {
  render($('subnets6-results'));
  $('subnets6-summary').textContent = '';
}

// Validate the fields in order; the first one that fails gets the message.
function run(mode) {
  let plan;
  let first;
  let field = prefix;
  try {
    const newPrefix = parseNewPrefix(prefix.value);
    setFieldError(prefix, null);
    field = net;
    plan = planSplit6(net.value, newPrefix);
    setFieldError(net, null);
    field = start;
    first = parseSubnetIndex(start.value, plan);
    setFieldError(start, null);
  } catch (error) {
    if (reportInputError(field, error, mode)) clear();
    return;
  }
  show(plan, first);
  const params = { net: net.value.trim(), new: String(plan.newPrefix), from: first > 0n ? first.toString() : undefined };
  ctx.updateUrl(params);
  if (mode !== 'load') ctx.remember(`${compressIPv6(plan.network)}/${plan.prefix} → /${plan.newPrefix}`);
}

function goTo(index) {
  start.value = index > 0n ? index.toString() : '';
  run('commit');
}

function show(plan, first) {
  const base = `${compressIPv6(plan.network)}/${plan.prefix}`;
  const count = formatBigCount(plan.count);
  $('subnets6-summary').textContent = t('{net} divides into {count} subnets of size /{prefix}.', { net: base, count, prefix: plan.newPrefix });

  const page = listSubnets(plan, first);
  const lastShown = page[page.length - 1].index;
  const lastPageStart = plan.count > BigInt(PAGE_SIZE) ? plan.count - BigInt(PAGE_SIZE) : 0n;
  const title = t('Subnets {from} to {to}', { from: formatBigCount(first), to: formatBigCount(lastShown) });

  render($('subnets6-results'),
    plan.hadHostBits && callout(t('The address had host bits set; the division starts at the network address {net}.', { net: base }), 'info'),
    !plan.nibbleAligned && callout(t('/{prefix} does not fall on a hexadecimal digit boundary (a multiple of 4), so the subnets are harder to read and to delegate in reverse DNS.', { prefix: plan.newPrefix }), 'warning'),
    plan.newPrefix > 64 && plan.newPrefix < 127 && callout(t('Subnets longer than /64 break SLAAC address autoconfiguration; use them only where addresses are set by hand or by DHCPv6.'), 'warning'),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Network'), base),
      resultItem(t('Number of subnets'), count, { note: t('2 to the power of {bits} ({bits} subnet bits).', { bits: plan.subnetBits }) }),
      resultItem(t('Addresses in each subnet'), formatBigCount(plan.subnetSize), { wide: plan.subnetSize > 10n ** 15n }),
      resultItem(t('First subnet'), page[0].index === 0n ? page[0].cidr : listSubnets(plan, 0n, 1)[0].cidr),
      resultItem(t('Last subnet'), listSubnets(plan, plan.count - 1n, 1)[0].cidr),
    ),
    h('h2', { class: 'section-title', text: title }),
    h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': title } },
      h('table', { class: 'data-table subnets6-table card-table' },
        h('thead', {}, h('tr', {},
          h('th', { attrs: { scope: 'col' }, text: '#' }),
          h('th', { attrs: { scope: 'col' }, text: t('Subnet') }),
          h('th', { attrs: { scope: 'col' }, text: t('Last address') }),
          h('th', { attrs: { scope: 'col' } }, h('span', { class: 'sr-only', text: t('Copy') })))),
        h('tbody', {}, page.map((subnet) => h('tr', {},
          h('td', { class: 'mono num', attrs: { 'data-label': '#' }, text: formatBigCount(subnet.index) }),
          h('td', { class: 'mono', attrs: { 'data-label': t('Subnet') }, text: subnet.cidr }),
          h('td', { class: 'mono', attrs: { 'data-label': t('Last address') }, text: compressIPv6(subnet.last) }),
          h('td', {}, copyButton(subnet.cidr, t('subnet {n}', { n: formatBigCount(subnet.index) })))))))),
    plan.count > BigInt(PAGE_SIZE) && h('div', { class: 'pager' },
      first > 0n && actionButton(t('First'), null, () => goTo(0n)),
      first > 0n && actionButton(t('Previous {n}', { n: PAGE_SIZE }), null, () => goTo(first > BigInt(PAGE_SIZE) ? first - BigInt(PAGE_SIZE) : 0n)),
      lastShown < plan.count - 1n && actionButton(t('Next {n}', { n: PAGE_SIZE }), null, () => goTo(lastShown + 1n)),
      first < lastPageStart && actionButton(t('Last'), null, () => goTo(lastPageStart)),
    ),
  );
}
