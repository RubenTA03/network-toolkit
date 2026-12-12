// View: do two hosts see each other as local (same subnet)?
import { describeSubnet, formatIPv4, parseCidr } from '../lib/ipv4.js';
import { compareHosts } from '../lib/ranges.js';
import { t } from '../lib/i18n.js';
import { callout, exampleButtons, h, render, reportInputError, setFieldError, wireForm } from '../ui/dom.js';
import { binaryRow } from './subnet.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = [
  { label: t('Same /24'), a: '192.168.1.10/24', b: '192.168.1.200' },
  { label: t('Split by /25'), a: '192.168.1.10/25', b: '192.168.1.200/25' },
  { label: t('Mismatched masks'), a: '192.168.1.10/24', b: '192.168.1.100/26' },
  { label: t('/31 link'), a: '10.0.0.0/31', b: '10.0.0.1/31' },
];

let ctx;
let inputA;
let inputB;

export const compareView = {
  id: 'compare',
  title: t('Same subnet?'),

  init(context) {
    ctx = context;
    inputA = $('compare-a');
    inputB = $('compare-b');
    wireForm($('compare-form'), [inputA, inputB], run);
    exampleButtons($('compare-examples'), EXAMPLES, (example) => {
      inputA.value = example.a;
      inputB.value = example.b;
      run('commit');
    });
  },

  load(params) {
    inputA.value = params.get('a') ?? EXAMPLES[0].a;
    inputB.value = params.get('b') ?? EXAMPLES[0].b;
    run('load');
  },
};

/** Parse one host field; returns null (and maybe shows the error) when invalid. */
function read(input, mode, defaultPrefix) {
  try {
    const value = parseCidr(input.value, { defaultPrefix });
    setFieldError(input, null);
    return value;
  } catch (error) {
    reportInputError(input, error, mode);
    return null;
  }
}

function run(mode) {
  const a = read(inputA, mode);
  // B may omit its prefix: then it is assumed to use the same mask as A.
  const b = a ? read(inputB, mode, a.prefix) : null;
  if (!a || !b) {
    if (mode !== 'live') {
      render($('compare-results'));
      $('compare-summary').textContent = '';
    }
    return;
  }
  const result = compareHosts(a.address, a.prefix, b.address, b.prefix);
  show(a, b, result);
  const params = { a: inputA.value.trim(), b: inputB.value.trim() };
  ctx.updateUrl(params);
  if (mode !== 'load') ctx.remember(t('{a} vs {b}', { a: params.a, b: params.b }));
}

function sideText(fromLabel, from, toLabel, local) {
  const params = { from: fromLabel, to: toLabel, cidr: `${formatIPv4(from.address)}/${from.prefix}` };
  return local
    ? t('{from} ({cidr}) sees {to} as local: it sends an ARP request and delivers the frame directly.', params)
    : t('{from} ({cidr}) sees {to} as remote: it sends the packet to its default gateway.', params);
}

function roleWarning(label, host) {
  const info = describeSubnet(host.address, host.prefix);
  if (info.role === 'host') return null;
  const params = { label, address: formatIPv4(host.address), cidr: `${formatIPv4(info.network)}/${host.prefix}` };
  return callout(info.role === 'network'
    ? t('{label} ({address}) is the network address of {cidr} and cannot be assigned to a host.', params)
    : t('{label} ({address}) is the broadcast address of {cidr} and cannot be assigned to a host.', params), 'warning');
}

function show(a, b, r) {
  const verdict = r.sameSubnet ? t('Yes, same subnet') : (r.aSeesBLocal || r.bSeesALocal) ? t('Inconsistent: masks do not match') : t('No, different subnets');
  const variant = r.sameSubnet ? 'ok' : (r.aSeesBLocal || r.bSeesALocal) ? 'warning' : 'neutral';
  $('compare-summary').textContent = t('{verdict}. Host A network {aNet}, host B network {bNet}.', {
    verdict,
    aNet: `${formatIPv4(r.aNetwork)}/${a.prefix}`,
    bNet: `${formatIPv4(r.bNetwork)}/${b.prefix}`,
  });

  render($('compare-results'),
    h('div', { class: `verdict verdict-${variant}` },
      h('p', { class: 'verdict-title', text: verdict }),
      h('p', { text: sideText(t('Host A'), a, t('host B'), r.aSeesBLocal) }),
      h('p', { text: sideText(t('Host B'), b, t('host A'), r.bSeesALocal) }),
    ),
    !r.masksMatch && callout(t('The two hosts use different masks. Traffic may work in one direction and fail in the other (for example, replies go to the gateway). Hosts on one segment should share the same mask.'), 'warning'),
    roleWarning(t('Host A'), a),
    roleWarning(t('Host B'), b),
    h('section', { class: 'panel binary-panel' },
      h('div', { class: 'panel-title-row' },
        h('h2', { text: t("Compared under host A's mask (/{prefix})", { prefix: a.prefix }) }),
        h('p', { class: 'legend' },
          h('span', { class: 'legend-swatch net' }), t('Must match'),
          h('span', { class: 'legend-swatch host' }), t('Ignored'))),
      h('div', { class: 'binary-rows' },
        binaryRow(t('Host A'), a.address, a.prefix),
        binaryRow(t('Host B'), b.address, a.prefix)),
      h('p', { class: 'hint', text: t('The two addresses share their first {bits} bits, so they would be in the same subnet with any prefix up to /{bits}.', { bits: r.commonPrefix }) }),
    ),
  );
}
