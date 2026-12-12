// View: IPv4 notation converter (dotted decimal, integer, hex, binary).
import { classifyIPv4, formatIPv4, parseAnyIPv4Notation, reverseDnsName, toDottedBinary, toHex } from '../lib/ipv4.js';
import { t } from '../lib/i18n.js';
import { exampleButtons, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';
import { binaryRow } from './subnet.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['192.168.1.10', '3232235786', '0x7F000001', '11000000.10101000.00000001.00001010', '4294967295'];

let ctx;
let input;

export const convertView = {
  id: 'convert',
  title: t('Address converter'),

  init(context) {
    ctx = context;
    input = $('convert-input');
    wireForm($('convert-form'), [input], run);
    exampleButtons($('convert-examples'), EXAMPLES, (example) => {
      input.value = example;
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? EXAMPLES[0];
    run('load');
  },
};

function run(mode) {
  let value;
  try {
    value = parseAnyIPv4Notation(input.value);
  } catch (error) {
    if (reportInputError(input, error, mode)) {
      render($('convert-results'));
      $('convert-summary').textContent = '';
    }
    return;
  }
  setFieldError(input, null);
  show(value);
  ctx.updateUrl({ q: input.value.trim() });
  if (mode !== 'load') ctx.remember(`${input.value.trim()} → ${formatIPv4(value)}`);
}

function show(value) {
  const dotted = formatIPv4(value);
  const octetsHex = [24, 16, 8, 0].map((shift) => ((value >>> shift) & 255).toString(16).toUpperCase().padStart(2, '0')).join('.');
  $('convert-summary').textContent = `${dotted} = ${value} = ${toHex(value)}`;

  render($('convert-results'),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Dotted decimal'), dotted),
      resultItem(t('Integer (32-bit unsigned)'), String(value), { note: t('How the address is stored: a1×256³ + a2×256² + a3×256 + a4.') }),
      resultItem(t('Hexadecimal'), toHex(value)),
      resultItem(t('Hex per octet'), octetsHex),
      resultItem(t('Binary'), toDottedBinary(value), { wide: true }),
      resultItem(t('IPv4-mapped IPv6'), `::ffff:${dotted}`, { note: t('How dual-stack sockets show an IPv4 client.') }),
      resultItem(t('Reverse DNS name'), reverseDnsName(value)),
      resultItem(t('Address type'), classifyIPv4(value).name, { mono: false, copy: false, wide: true }),
    ),
    h('section', { class: 'panel binary-panel' },
      h('h2', { text: t('Bits and place values') }),
      h('div', { class: 'binary-rows' }, binaryRow(t('Address'), value, 32)),
      h('p', { class: 'hint', text: t('Each octet is 8 bits with place values 128, 64, 32, 16, 8, 4, 2, 1. For example 192 = 128 + 64 = 11000000.') }),
    ),
  );
}
