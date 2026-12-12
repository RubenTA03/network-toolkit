import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError, formatIPv4, parseIPv4 } from '../js/lib/ipv4.js';
import { aggregate, compareHosts, parseRangeOrCidr, rangeToCidrs, supernet } from '../js/lib/ranges.js';

const ip = parseIPv4;
const cidrs = (blocks) => blocks.map((b) => b.cidr);

test('rangeToCidrs for an aligned block', () => {
  assert.deepEqual(cidrs(rangeToCidrs(ip('10.0.0.0'), ip('10.0.0.255'))), ['10.0.0.0/24']);
});

test('rangeToCidrs for an unaligned range', () => {
  assert.deepEqual(cidrs(rangeToCidrs(ip('192.168.1.10'), ip('192.168.1.20'))), [
    '192.168.1.10/31', '192.168.1.12/30', '192.168.1.16/30', '192.168.1.20/32',
  ]);
});

test('rangeToCidrs for the whole space and single addresses', () => {
  assert.deepEqual(cidrs(rangeToCidrs(0, 4294967295)), ['0.0.0.0/0']);
  assert.deepEqual(cidrs(rangeToCidrs(4294967295, 4294967295)), ['255.255.255.255/32']);
  assert.deepEqual(cidrs(rangeToCidrs(ip('0.0.0.1'), 4294967295)).length, 32);
  assert.throws(() => rangeToCidrs(10, 5), InputError);
});

test('parseRangeOrCidr accepts ranges, CIDRs and single addresses', () => {
  assert.deepEqual(parseRangeOrCidr('10.0.0.1 - 10.0.0.9'), { start: ip('10.0.0.1'), end: ip('10.0.0.9') });
  assert.deepEqual(parseRangeOrCidr('10.0.0.77/24'), { start: ip('10.0.0.0'), end: ip('10.0.0.255') });
  assert.deepEqual(parseRangeOrCidr('10.0.0.5'), { start: ip('10.0.0.5'), end: ip('10.0.0.5') });
  assert.throws(() => parseRangeOrCidr('10.0.0.9-10.0.0.1'), InputError);
  assert.throws(() => parseRangeOrCidr(''), InputError);
});

test('aggregate merges adjacent and overlapping blocks', () => {
  const result = aggregate(['192.168.0.0/24', '192.168.1.0/24', '192.168.2.0/23', '192.168.3.10']);
  assert.deepEqual(cidrs(result.blocks), ['192.168.0.0/22']);
  assert.equal(result.totalAddresses, 1024);
});

test('aggregate keeps separate blocks apart and reports bad lines', () => {
  assert.deepEqual(cidrs(aggregate(['10.0.0.0/24', '10.0.2.0/24']).blocks), ['10.0.0.0/24', '10.0.2.0/24']);
  assert.throws(() => aggregate(['10.0.0.0/24', 'nope']), /Line 2/);
  assert.throws(() => aggregate([]), InputError);
});

test('supernet finds the smallest covering block', () => {
  const s = supernet(ip('192.168.0.0'), ip('192.168.3.255'));
  assert.equal(s.cidr, '192.168.0.0/22');
  assert.equal(s.extraAddresses, 0);
  const s2 = supernet(ip('10.0.0.0'), ip('10.0.2.255'));
  assert.equal(s2.cidr, '10.0.0.0/22');
  assert.equal(s2.extraAddresses, 256);
  assert.equal(supernet(0, 4294967295).cidr, '0.0.0.0/0');
});

test('compareHosts in the same subnet', () => {
  const r = compareHosts(ip('192.168.1.10'), 24, ip('192.168.1.200'), 24);
  assert.equal(r.sameSubnet, true);
  assert.equal(formatIPv4(r.aNetwork), '192.168.1.0');
});

test('compareHosts in different subnets', () => {
  const r = compareHosts(ip('192.168.1.10'), 25, ip('192.168.1.200'), 25);
  assert.equal(r.sameSubnet, false);
  assert.equal(r.aSeesBLocal, false);
  assert.equal(r.commonPrefix, 24);
});

test('compareHosts with mismatched masks is asymmetric', () => {
  // A (/24) thinks B is local, but B (/26) sends traffic for A to its gateway.
  const r = compareHosts(ip('192.168.1.10'), 24, ip('192.168.1.100'), 26);
  assert.equal(r.aSeesBLocal, true);
  assert.equal(r.bSeesALocal, false);
  assert.equal(r.sameSubnet, false);
  assert.equal(r.masksMatch, false);
});

test('compareHosts with /32 and /0', () => {
  assert.equal(compareHosts(ip('10.0.0.1'), 32, ip('10.0.0.1'), 32).sameSubnet, true);
  assert.equal(compareHosts(ip('10.0.0.1'), 32, ip('10.0.0.2'), 32).sameSubnet, false);
  assert.equal(compareHosts(ip('1.1.1.1'), 0, ip('200.1.1.1'), 0).sameSubnet, true);
});
