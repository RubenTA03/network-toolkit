// View: random password generator. Nothing is stored, sent or put in the URL.
import { alphabetSize, entropyBits, generatePassword, parseLength, strength } from '../lib/password.js';
import { plural, t } from '../lib/i18n.js';
import { badge, callout, h, render, reportInputError, resultItem, setFieldError } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const BADGE = { weak: 'danger', fair: 'special', strong: 'ok', 'very-strong': 'ok' };
const SETS = [['lower', 'l'], ['upper', 'u'], ['digits', 'd'], ['symbols', 's'], ['ambiguous', 'x']];

let ctx;
let length;
let count;
let setsBox;

export const passwordView = {
  id: 'password',
  title: 'Password generator',

  init(context) {
    ctx = context;
    length = $('password-length');
    count = $('password-count');
    setsBox = $('password-sets');
    $('password-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run('commit');
    });
    for (const control of [length, count, ...setsBox.querySelectorAll('input')]) control.addEventListener('change', () => run('commit'));
  },

  // Only the options travel in the URL, never a password.
  load(params) {
    length.value = params.get('len') ?? '16';
    if (['1', '5', '10'].includes(params.get('n'))) count.value = params.get('n');
    const sets = params.get('set');
    if (sets !== null) for (const [name, letter] of SETS) $(`password-${name}`).checked = sets.includes(letter);
    run('load');
  },
};

function options() {
  return {
    lower: $('password-lower').checked,
    upper: $('password-upper').checked,
    digits: $('password-digits').checked,
    symbols: $('password-symbols').checked,
    avoidAmbiguous: $('password-ambiguous').checked,
  };
}

function clear() {
  render($('password-results'));
  $('password-summary').textContent = '';
}

function run(mode) {
  const opts = options();
  let size;
  try {
    opts.length = parseLength(length.value);
    setFieldError(length, null);
  } catch (error) {
    if (reportInputError(length, error, mode)) clear();
    return;
  }
  const passwords = [];
  try {
    size = alphabetSize(opts);
    for (let i = 0; i < Number(count.value); i += 1) passwords.push(generatePassword(opts));
    setFieldError(setsBox, null);
  } catch (error) {
    if (reportInputError(setsBox, error, mode)) clear();
    return;
  }
  ctx.updateUrl({
    len: String(opts.length),
    n: count.value,
    set: SETS.filter(([name]) => $(`password-${name}`).checked).map(([, letter]) => letter).join(''),
  });

  const bits = entropyBits(opts.length, size);
  const level = strength(bits);
  $('password-summary').textContent = plural(passwords.length,
    '{n} password of {length} characters, about {bits} bits of entropy.',
    '{n} passwords of {length} characters, about {bits} bits of entropy each.',
    { length: opts.length, bits: Math.round(bits) });

  render($('password-results'),
    h('dl', { class: 'results-grid panel password-list' },
      passwords.map((password, i) => resultItem(t('Password {n}', { n: i + 1 }), password, { wide: true }))),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Strength'), t(level.label), {
        copy: false, mono: false,
        valueNode: h('span', {}, badge(t(level.label), BADGE[level.level]), ' ', t('{bits} bits of entropy', { bits: Math.round(bits) })),
        note: t('Entropy = length × log2(alphabet size). It measures how many guesses a brute-force attack needs.'),
      }),
      resultItem(t('Alphabet'), plural(size, '{n} possible character', '{n} possible characters'), { copy: false, mono: false }),
    ),
    level.level === 'weak' && callout(t('Under 50 bits a password can be guessed by brute force. Make it longer or add more kinds of characters.'), 'warning'),
    callout(t('Use a different password for every account and keep them in a password manager. Press Generate for a new batch.'), 'info'),
  );
}
