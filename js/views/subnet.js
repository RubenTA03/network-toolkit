// View: IPv4 subnet calculator.
import {
  InputError,
  describeSubnet,
  formatIPv4,
  parseCidr,
  parseIPv4,
  prefixToMask,
  toBinaryString,
  toHex,
} from '../lib/ipv4.js';
import { t, plural, mark } from '../lib/i18n.js';
import { actionButton, badge, callout, debounce, exampleButtons, formatNumber, h, render, resultItem, setFieldError } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['192.168.1.10/24', '172.16.5.70/27', '10.0.0.1/31', '100.64.12.9 255.192.0.0', '169.254.3.4/16'];
const SCOPE_BADGE = { private: 'private', public: 'public', special: 'special' };
// Text of the colour badge; the keys above are CSS variants and stay English.
const SCOPE_LABEL = { private: mark('private'), public: mark('public'), special: mark('special') };

let ctx;
let input;
let prefixSelect;

export const subnetView = {
  id: 'subnet',
  title: t('Subnet calculator'),

  init(context) {
    ctx = context;
    input = $('subnet-address');
    prefixSelect = $('subnet-prefix');

    // 33 options, /0 to /32, each with its dotted mask so people who think in masks can pick one.
    render(prefixSelect, Array.from({ length: 33 }, (_, prefix) =>
      h('option', { attrs: { value: prefix }, text: `/${prefix}  (${formatIPv4(prefixToMask(prefix))})` })));
    prefixSelect.value = '24';

    exampleButtons($('subnet-examples'), EXAMPLES, (example) => {
      input.value = example;
      run('commit');
    });

    input.addEventListener('input', debounce(() => run('live')));
    input.addEventListener('change', () => run('commit'));
    prefixSelect.addEventListener('change', () => {
      // The select wins: drop any prefix typed in the text field so both agree.
      input.value = input.value.trim().split(/[\s/]/)[0];
      run('commit');
    });
    $('subnet-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? '192.168.1.10/24';
    run('load');
  },
};

/** Read the inputs. A prefix written in the text field overrides the select. */
function readInput() {
  const text = input.value.trim();
  if (/[\s/]/.test(text)) {
    const { address, prefix } = parseCidr(text);
    prefixSelect.value = String(prefix);
    return { address, prefix };
  }
  return { address: parseIPv4(text), prefix: Number(prefixSelect.value) };
}

/**
 * mode: 'live' while typing (errors stay quiet unless already shown),
 * 'commit' on submit/blur (errors shown, history saved), 'load' from the URL.
 */
function run(mode) {
  if (input.value.trim() === '') {
    setFieldError(input, mode === 'commit' ? t('Enter an IPv4 address, for example 192.168.1.10/24.') : null);
    render($('subnet-results'));
    $('subnet-summary').textContent = '';
    return;
  }
  let parsed;
  try {
    parsed = readInput();
  } catch (error) {
    if (!(error instanceof InputError)) throw error;
    if (mode !== 'live' || input.getAttribute('aria-invalid') === 'true') {
      setFieldError(input, error.message);
      render($('subnet-results'));
      $('subnet-summary').textContent = '';
    }
    return;
  }
  setFieldError(input, null);
  const info = describeSubnet(parsed.address, parsed.prefix);
  const cidr = `${formatIPv4(parsed.address)}/${parsed.prefix}`;
  showResults(info);
  ctx.updateUrl({ q: cidr });
  if (mode !== 'load') ctx.remember(cidr);
}

function showResults(info) {
  const ip = formatIPv4;
  const networkCidr = `${ip(info.network)}/${info.prefix}`;
  $('subnet-summary').textContent = plural(info.usableHosts,
    '{cidr} · {hosts} usable host · {type}', '{cidr} · {hosts} usable hosts · {type}',
    { cidr: networkCidr, hosts: formatNumber(info.usableHosts), type: info.classification.name });

  const notes = [];
  if (info.role === 'network') notes.push(callout(t('{address} is the network address of this subnet, so it cannot be assigned to a host.', { address: ip(info.address) }), 'warning'));
  if (info.role === 'broadcast') notes.push(callout(t('{address} is the broadcast address of this subnet, so it cannot be assigned to a host.', { address: ip(info.address) }), 'warning'));
  if (info.prefix === 31) notes.push(callout(t('/31 is used for point-to-point links (RFC 3021): both addresses are usable and there is no broadcast address.')));
  if (info.prefix === 32) notes.push(callout(t('/32 is a single address, used for host routes, loopback interfaces and firewall rules.')));

  const hostRange = info.firstHost === info.lastHost ? ip(info.firstHost) : `${ip(info.firstHost)} – ${ip(info.lastHost)}`;

  render($('subnet-results'),
    notes,
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Network address'), networkCidr),
      resultItem(t('Broadcast address'), info.broadcast === null ? t('None') : ip(info.broadcast), {
        copy: info.broadcast !== null,
        note: info.broadcast === null ? t('A /31 or /32 has no broadcast address.') : null,
      }),
      resultItem(t('Usable host range'), hostRange, { wide: true }),
      resultItem(t('Usable hosts'), formatNumber(info.usableHosts), { copy: false }),
      resultItem(t('Total addresses'), formatNumber(info.totalAddresses), { copy: false, note: `2^${32 - info.prefix}` }),
      resultItem(t('Subnet mask'), ip(info.mask)),
      resultItem(t('Wildcard mask'), ip(info.wildcard), { note: t('Inverse of the mask, used in Cisco ACLs and OSPF.') }),
      resultItem(t('Address type'), info.classification.name, {
        copy: false,
        mono: false,
        wide: true,
        valueNode: h('span', {}, badge(t(SCOPE_LABEL[info.classification.scope]), SCOPE_BADGE[info.classification.scope]), ' ', info.classification.name),
        note: info.classification.description,
      }),
      resultItem(t('Class (historic)'), info.ipClass, {
        copy: false,
        mono: false,
        note: info.classDefaultPrefix ? t('Classful default /{prefix}. Classes were replaced by CIDR in 1993.', { prefix: info.classDefaultPrefix }) : t('Class D is multicast and class E is reserved.'),
      }),
      resultItem(t('Address as hex / integer'), `${toHex(info.address)} / ${info.address}`, { copy: false }),
      resultItem(t('Reverse DNS name (PTR)'), info.reverseName, { wide: true }),
    ),
    binaryPanel(info),
    neighbours(info),
  );
}

/** Binary view: network bits and host bits in different colours, split at the prefix. */
function binaryPanel(info) {
  const rows = [
    [t('Address'), info.address],
    [t('Mask'), info.mask],
    [t('Network'), info.network],
  ];
  if (info.broadcast !== null) rows.push([t('Broadcast'), info.broadcast]);

  return h('section', { class: 'panel binary-panel', attrs: { 'aria-labelledby': 'binary-title' } },
    h('div', { class: 'panel-title-row' },
      h('h2', { id: 'binary-title', text: t('Binary view') }),
      h('p', { class: 'legend' },
        h('span', { class: 'legend-swatch net' }), t('Network bits ({n})', { n: info.prefix }),
        h('span', { class: 'legend-swatch host' }), t('Host bits ({n})', { n: 32 - info.prefix })),
    ),
    h('div', { class: 'binary-rows' }, rows.map(([label, value]) => binaryRow(label, value, info.prefix))),
    h('p', { class: 'hint', text: t('Network = address AND mask. Broadcast = network OR wildcard (all host bits set to 1).') }),
  );
}

export function binaryRow(label, value, prefix) {
  const bits = toBinaryString(value);
  const octets = [0, 1, 2, 3].map((o) =>
    h('span', { class: 'octet' },
      [...bits.slice(o * 8, o * 8 + 8)].map((bit, i) => {
        const index = o * 8 + i;
        const classes = ['bit', index < prefix ? 'net' : 'host'];
        if (index === prefix && prefix !== 0) classes.push('boundary');
        return h('span', { class: classes.join(' '), text: bit });
      })));
  const dotted = bits.match(/.{8}/g).join('.');
  return h('div', { class: 'binary-row' },
    h('span', { class: 'binary-label', text: label }),
    h('span', { class: 'binary-bits mono', attrs: { 'aria-label': t('{label} in binary: {bits}', { label, bits: dotted }) } },
      h('span', { attrs: { 'aria-hidden': 'true' } }, octets)),
    h('span', { class: 'binary-decimal mono', text: formatIPv4(value) }),
  );
}

/** Buttons to jump to the previous and next subnet of the same size. */
function neighbours(info) {
  const size = info.totalAddresses;
  const prev = info.network - size;
  const next = info.network + size;
  const go = (network) => () => {
    input.value = `${formatIPv4(network)}/${info.prefix}`;
    run('commit');
  };
  if (info.prefix === 0) return null;
  return h('div', { class: 'neighbour-nav' },
    prev >= 0 && actionButton(t('Previous: {cidr}', { cidr: `${formatIPv4(prev)}/${info.prefix}` }), 'arrowLeft', go(prev)),
    next <= 0xffffffff && actionButton(t('Next: {cidr}', { cidr: `${formatIPv4(next)}/${info.prefix}` }), 'arrowRight', go(next), 'icon-end'),
  );
}
