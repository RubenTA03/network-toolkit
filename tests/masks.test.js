import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import { describeMask, maskTable, parseMaskInput, relativeTo24, wildcardMask } from '../js/lib/masks.js';

test('parseMaskInput reads a prefix with or without slash', () => {
  assert.deepEqual(parseMaskInput('/26'), { prefix: 26, kind: 'prefix' });
  assert.deepEqual(parseMaskInput(' 8 '), { prefix: 8, kind: 'prefix' });
  assert.deepEqual(parseMaskInput('/0'), { prefix: 0, kind: 'prefix' });
  assert.deepEqual(parseMaskInput('32'), { prefix: 32, kind: 'prefix' });
});

test('parseMaskInput reads dotted and hexadecimal masks', () => {
  assert.deepEqual(parseMaskInput('255.255.255.192'), { prefix: 26, kind: 'mask' });
  assert.deepEqual(parseMaskInput('255.255.0.0'), { prefix: 16, kind: 'mask' });
  assert.deepEqual(parseMaskInput('0xFFFFFF00'), { prefix: 24, kind: 'mask' });
});

test('parseMaskInput recognises wildcard masks', () => {
  assert.deepEqual(parseMaskInput('0.0.0.63'), { prefix: 26, kind: 'wildcard' });
  assert.deepEqual(parseMaskInput('0.0.255.255'), { prefix: 16, kind: 'wildcard' });
  // The two ambiguous values are read as masks.
  assert.equal(parseMaskInput('0.0.0.0').kind, 'mask');
  assert.equal(parseMaskInput('255.255.255.255').kind, 'mask');
});

test('parseMaskInput turns a host count into the smallest subnet that fits', () => {
  assert.deepEqual(parseMaskInput('50 hosts'), { prefix: 26, kind: 'hosts', hosts: 50 });
  assert.deepEqual(parseMaskInput('254h'), { prefix: 24, kind: 'hosts', hosts: 254 });
  assert.deepEqual(parseMaskInput('255 hosts'), { prefix: 23, kind: 'hosts', hosts: 255 });
  assert.deepEqual(parseMaskInput('2 host'), { prefix: 30, kind: 'hosts', hosts: 2 });
  // A bare number above 32 cannot be a prefix.
  assert.deepEqual(parseMaskInput('500'), { prefix: 23, kind: 'hosts', hosts: 500 });
});

test('parseMaskInput rejects what is not a mask', () => {
  for (const bad of ['', '/33', '255.0.255.0', '255.255.255.1', 'abc', '0 hosts', '99999999999 hosts', '1.2.3']) {
    assert.throws(() => parseMaskInput(bad), InputError, bad);
  }
});

test('describeMask gives every notation of a prefix', () => {
  const m = describeMask(26);
  assert.equal(m.mask, '255.255.255.192');
  assert.equal(m.wildcard, '0.0.0.63');
  assert.equal(m.binary, '11111111.11111111.11111111.11000000');
  assert.equal(m.addresses, 64);
  assert.equal(m.usable, 62);
  assert.equal(m.hostBits, 6);
  assert.match(m.hex, /ffffffc0/i);
});

test('describeMask handles the edges /0, /31 and /32', () => {
  assert.equal(describeMask(0).mask, '0.0.0.0');
  assert.equal(describeMask(0).wildcard, '255.255.255.255');
  assert.equal(describeMask(0).addresses, 4294967296);
  assert.equal(describeMask(31).usable, 2);
  assert.equal(describeMask(32).usable, 1);
  assert.equal(wildcardMask(32), 0);
});

test('relativeTo24 compares a block with a /24', () => {
  assert.deepEqual(relativeTo24(22), { count: 4, fraction: 1 });
  assert.deepEqual(relativeTo24(24), { count: 1, fraction: 1 });
  assert.deepEqual(relativeTo24(27), { count: 1, fraction: 8 });
});

test('maskTable lists the 33 masks in order', () => {
  const table = maskTable();
  assert.equal(table.length, 33);
  assert.equal(table[0].cidr, '/0');
  assert.equal(table[24].mask, '255.255.255.0');
  assert.equal(table[32].mask, '255.255.255.255');
  // Each step halves the block.
  for (let i = 1; i <= 32; i += 1) assert.equal(table[i].addresses * 2, table[i - 1].addresses);
});
