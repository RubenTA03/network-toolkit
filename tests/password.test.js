import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import {
  AMBIGUOUS, CHARSETS, alphabetSize, entropyBits, generatePassword, parseLength, randomIndex, selectedSets, strength,
} from '../js/lib/password.js';

/** Fake random source that returns the given 32-bit values in order (and repeats). */
function fixedRandom(...values) {
  let i = 0;
  const fn = (array) => {
    array[0] = values[i % values.length];
    i += 1;
    return array;
  };
  fn.calls = () => i;
  return fn;
}

test('randomIndex stays inside the range', () => {
  for (let i = 0; i < 500; i += 1) {
    const n = randomIndex(7);
    assert.ok(Number.isInteger(n) && n >= 0 && n < 7);
  }
  assert.equal(randomIndex(1), 0);
  assert.throws(() => randomIndex(0), RangeError);
});

test('randomIndex throws away draws that would bias the result', () => {
  // For max = 3 the largest multiple of 3 below 2^32 is 4294967295; the value
  // 4294967295 itself must be rejected and the next draw used.
  const random = fixedRandom(4294967295, 5);
  assert.equal(randomIndex(3, random), 2);
  assert.equal(random.calls(), 2);
});

test('generatePassword respects the length and the groups chosen', () => {
  const password = generatePassword({ length: 24, lower: true, upper: true, digits: true, symbols: true });
  assert.equal(password.length, 24);
  assert.match(password, /[a-z]/);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[0-9]/);
  assert.ok([...password].some((c) => CHARSETS.symbols.includes(c)));
});

test('generatePassword uses only the groups chosen', () => {
  for (let i = 0; i < 50; i += 1) {
    assert.match(generatePassword({ length: 12, lower: false, upper: false, digits: true, symbols: false }), /^[0-9]{12}$/);
    assert.match(generatePassword({ length: 8, lower: true, upper: false, digits: false }), /^[a-z]{8}$/);
  }
});

test('every chosen group appears even in the shortest password', () => {
  for (let i = 0; i < 200; i += 1) {
    const password = generatePassword({ length: 4, lower: true, upper: true, digits: true, symbols: true });
    assert.equal(password.length, 4);
    assert.match(password, /[a-z]/);
    assert.match(password, /[A-Z]/);
    assert.match(password, /[0-9]/);
  }
});

test('avoidAmbiguous leaves out look-alike characters', () => {
  for (let i = 0; i < 100; i += 1) {
    const password = generatePassword({ length: 40, symbols: true, avoidAmbiguous: true });
    for (const c of AMBIGUOUS) assert.ok(!password.includes(c), `${c} in ${password}`);
  }
  assert.equal(selectedSets({ lower: false, upper: false, digits: true, avoidAmbiguous: true })[0], '23456789');
});

test('generatePassword is deterministic with a fixed random source', () => {
  const a = generatePassword({ length: 10 }, fixedRandom(1, 2, 3, 4, 5, 6, 7));
  const b = generatePassword({ length: 10 }, fixedRandom(1, 2, 3, 4, 5, 6, 7));
  assert.equal(a, b);
});

test('two passwords in a row are different', () => {
  assert.notEqual(generatePassword({ length: 20 }), generatePassword({ length: 20 }));
});

test('generatePassword rejects impossible options', () => {
  assert.throws(() => generatePassword({ lower: false, upper: false, digits: false, symbols: false }), InputError);
  assert.throws(() => generatePassword({ length: 3 }), InputError);
  assert.throws(() => generatePassword({ length: 129 }), InputError);
  assert.throws(() => generatePassword({ length: 12.5 }), InputError);
});

test('parseLength validates the field', () => {
  assert.equal(parseLength(' 16 '), 16);
  for (const bad of ['', 'abc', '3', '129', '-5', '1e2']) assert.throws(() => parseLength(bad), InputError, bad);
});

test('entropy and strength', () => {
  assert.equal(alphabetSize({ lower: true, upper: true, digits: true, symbols: false }), 62);
  assert.equal(alphabetSize({ lower: false, upper: false, digits: true }), 10);
  assert.equal(entropyBits(8, 16), 32);
  assert.ok(Math.abs(entropyBits(16, 62) - 95.27) < 0.01);
  assert.equal(entropyBits(10, 1), 0);
  assert.equal(strength(32).level, 'weak');
  assert.equal(strength(60).level, 'fair');
  assert.equal(strength(95).level, 'strong');
  assert.equal(strength(128).level, 'very-strong');
});
