// View: range <-> CIDR conversion and route aggregation.
import { formatIPv4 } from '../lib/ipv4.js';
import { t, plural } from '../lib/i18n.js';
import { aggregate, supernet } from '../lib/ranges.js';
import { callout, copyButton, exampleButtons, formatNumber, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = [
  { label: t('Unaligned range'), text: '192.168.1.10 - 192.168.1.20' },
  { label: t('Merge four /24s'), text: '10.1.0.0/24\n10.1.1.0/24\n10.1.2.0/24\n10.1.3.0/24' },
  { label: t('DHCP pool'), text: '172.16.0.100 - 172.16.0.199' },
  { label: t('Overlapping list'), text: '192.168.0.0/24\n192.168.0.128/25\n192.168.1.0 - 192.168.1.255\n192.168.3.7' },
];

let ctx;
let input;

export const rangesView = {
  id: 'ranges',
  title: t('Range ↔ CIDR'),

  init(context) {
    ctx = context;
    input = $('ranges-input');
    wireForm($('ranges-form'), [input], run);
    exampleButtons($('ranges-examples'), EXAMPLES, (example) => {
      input.value = example.text;
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? EXAMPLES[0].text;
    run('load');
  },
};

const lines = () => input.value.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean);

function run(mode) {
  let result;
  try {
    result = aggregate(lines());
  } catch (error) {
    if (reportInputError(input, error, mode)) {
      render($('ranges-results'));
      $('ranges-summary').textContent = '';
    }
    return;
  }
  setFieldError(input, null);
  show(result);
  const text = lines().join('\n');
  ctx.updateUrl({ q: text });
  if (mode !== 'load') ctx.remember(lines().length === 1 ? text : t('{count} ranges → {blocks} blocks', { count: lines().length, blocks: result.blocks.length }));
}

function show(result) {
  const { blocks, ranges } = result;
  const lowest = ranges[0].start;
  const highest = ranges[ranges.length - 1].end;
  const summary = supernet(lowest, highest);

  $('ranges-summary').textContent = plural(blocks.length,
    '{n} CIDR block · {addresses} addresses', '{n} CIDR blocks · {addresses} addresses',
    { addresses: formatNumber(result.totalAddresses) });

  render($('ranges-results'),
    h('section', { class: 'panel' },
      h('div', { class: 'panel-title-row' },
        h('h2', { text: t('Smallest exact CIDR list') }),
        copyButton(() => blocks.map((b) => b.cidr).join('\n'), t('CIDR list'))),
      h('ol', { class: 'cidr-list mono' }, blocks.map((b) =>
        h('li', {},
          h('span', { text: b.cidr }),
          h('span', { class: 'muted', text: `${formatIPv4(b.network)} – ${formatIPv4(b.network + 2 ** (32 - b.prefix) - 1)} · ${formatNumber(2 ** (32 - b.prefix))}` })))),
      ranges.length > 1 && h('p', { class: 'hint', text: t('Overlapping and adjacent entries were merged into {n} separate ranges.', { n: ranges.length }) }),
    ),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Single summary route (supernet)'), summary.cidr, {
        note: summary.extraAddresses === 0
          ? t('Covers exactly the same addresses.')
          : plural(summary.extraAddresses, 'Also includes {count} address that is not in your list.', 'Also includes {count} addresses that are not in your list.', { count: formatNumber(summary.extraAddresses) }),
      }),
      resultItem(t('Lowest address'), formatIPv4(lowest)),
      resultItem(t('Highest address'), formatIPv4(highest)),
    ),
    blocks.length > 1 && summary.extraAddresses > 0
      && callout(t('A summary route that covers more than you own can attract traffic for addresses you do not have. Prefer the exact list in routing and firewall rules.')),
  );
}
