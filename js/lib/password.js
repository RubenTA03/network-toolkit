// Random password generator.
// Uses the browser's cryptographic generator (crypto.getRandomValues), never
// Math.random, which is predictable. Nothing here stores or sends the password.
import { InputError } from './ipv4.js';
import { mark, t } from './i18n.js';

export const CHARSETS = {
  lower: 'abcdefghijklmnopqrstuvwxyz',
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
};
// Characters that look alike in many fonts: easy to misread over the phone or on paper.
export const AMBIGUOUS = 'Il1|O0o';
export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;

const systemRandom = (array) => globalThis.crypto.getRandomValues(array);

/**
 * Unbiased random integer in [0, max).
 * `value % max` alone would favour the low numbers, because 2^32 is not a multiple of
 * most values of max. Rejection sampling fixes it: draws above the largest multiple of
 * max are thrown away and drawn again.
 */
export function randomIndex(max, random = systemRandom) {
  if (!Number.isInteger(max) || max < 1 || max > 2 ** 32) throw new RangeError('max must be an integer from 1 to 2^32');
  const limit = Math.floor(2 ** 32 / max) * max;
  const buffer = new Uint32Array(1);
  for (;;) {
    random(buffer);
    if (buffer[0] < limit) return buffer[0] % max;
  }
}

/** The character groups chosen, each one without the ambiguous characters if asked. */
export function selectedSets({ lower = true, upper = true, digits = true, symbols = false, avoidAmbiguous = false } = {}) {
  const chosen = { lower, upper, digits, symbols };
  return Object.keys(CHARSETS)
    .filter((name) => chosen[name])
    .map((name) => (avoidAmbiguous ? [...CHARSETS[name]].filter((c) => !AMBIGUOUS.includes(c)).join('') : CHARSETS[name]));
}

export function parseLength(text) {
  const value = String(text ?? '').trim();
  if (!/^\d+$/.test(value)) throw new InputError(t('Enter the length as a number from {min} to {max}.', { min: MIN_LENGTH, max: MAX_LENGTH }));
  const length = Number(value);
  if (length < MIN_LENGTH || length > MAX_LENGTH) throw new InputError(t('The length must be from {min} to {max} characters.', { min: MIN_LENGTH, max: MAX_LENGTH }));
  return length;
}

/**
 * Generate one password of `length` characters with at least one character of every
 * group chosen (most password policies ask for that).
 */
export function generatePassword(options = {}, random = systemRandom) {
  const { length = 16 } = options;
  const sets = selectedSets(options);
  if (sets.length === 0) throw new InputError(t('Choose at least one kind of character.'));
  if (!Number.isInteger(length) || length < MIN_LENGTH || length > MAX_LENGTH) {
    throw new InputError(t('The length must be from {min} to {max} characters.', { min: MIN_LENGTH, max: MAX_LENGTH }));
  }
  const alphabet = sets.join('');
  const chars = sets.map((set) => set[randomIndex(set.length, random)]);
  while (chars.length < length) chars.push(alphabet[randomIndex(alphabet.length, random)]);
  // Fisher-Yates shuffle, so the guaranteed characters do not always come first.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1, random);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

/** Size of the alphabet the options give. */
export function alphabetSize(options = {}) {
  return selectedSets(options).join('').length;
}

/**
 * Entropy in bits: length × log2(alphabet size). It measures how many guesses a
 * brute-force attack needs (2^bits at worst) for a password chosen at random.
 */
export function entropyBits(length, size) {
  if (size < 2 || length < 1) return 0;
  return length * Math.log2(size);
}

/** Rough reading of the entropy. The thresholds are a common rule of thumb, not a standard. */
export function strength(bits) {
  if (bits < 50) return { level: 'weak', label: mark('Weak') };
  if (bits < 75) return { level: 'fair', label: mark('Fair') };
  if (bits < 100) return { level: 'strong', label: mark('Strong') };
  return { level: 'very-strong', label: mark('Very strong') };
}
