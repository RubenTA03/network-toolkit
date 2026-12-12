import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import { compressIPv6 } from '../js/lib/ipv6.js';
import { PAGE_SIZE, listSubnets, parseNewPrefix, parseSubnetIndex, planSplit6, subnetAt } from '../js/lib/ipv6-subnets.js';

test('planSplit6 counts the subnets of a /48 split into /64', () => {
  const plan = planSplit6('2001:db8:abcd::/48', 64);
  assert.equal(plan.count, 65536n);
  assert.equal(plan.subnetBits, 16);
  assert.equal(plan.subnetSize, 2n ** 64n);
  assert.equal(plan.nibbleAligned, true);
  assert.equal(plan.hadHostBits, false);
  assert.equal(compressIPv6(plan.network), '2001:db8:abcd::');
});

test('planSplit6 starts from the network even if host bits were typed', () => {
  const plan = planSplit6('2001:db8:abcd:12::1/48', 52);
  assert.equal(compressIPv6(plan.network), '2001:db8:abcd::');
  assert.equal(plan.hadHostBits, true);
  assert.equal(plan.count, 16n);
});

test('subnetAt returns the right subnet by number', () => {
  const plan = planSplit6('2001:db8:abcd::/48', 64);
  assert.equal(subnetAt(plan, 0).cidr, '2001:db8:abcd::/64');
  assert.equal(subnetAt(plan, 1).cidr, '2001:db8:abcd:1::/64');
  assert.equal(subnetAt(plan, 255n).cidr, '2001:db8:abcd:ff::/64');
  assert.equal(subnetAt(plan, 65535n).cidr, '2001:db8:abcd:ffff::/64');
  assert.equal(compressIPv6(subnetAt(plan, 1).last), '2001:db8:abcd:1:ffff:ffff:ffff:ffff');
  assert.throws(() => subnetAt(plan, 65536n), InputError);
});

test('splits that are not on a hex digit boundary', () => {
  const plan = planSplit6('2001:db8::/32', 34);
  assert.equal(plan.nibbleAligned, false);
  assert.deepEqual(listSubnets(plan).map((s) => s.cidr), [
    '2001:db8::/34', '2001:db8:4000::/34', '2001:db8:8000::/34', '2001:db8:c000::/34',
  ]);
});

test('huge splits are counted without being listed', () => {
  const plan = planSplit6('2001:db8::/32', 128);
  assert.equal(plan.count, 2n ** 96n);
  const page = listSubnets(plan, 2n ** 96n - 2n);
  assert.equal(page.length, 2);
  assert.equal(page[1].cidr, '2001:db8:ffff:ffff:ffff:ffff:ffff:ffff/128');
  assert.equal(listSubnets(plan).length, PAGE_SIZE);
});

test('the last subnet ends where the original network ends', () => {
  const plan = planSplit6('fd00:1234::/56', 60);
  const last = subnetAt(plan, plan.count - 1n);
  assert.equal(compressIPv6(last.last), 'fd00:1234:0:ff:ffff:ffff:ffff:ffff');
});

test('planSplit6 rejects impossible splits', () => {
  assert.throws(() => planSplit6('2001:db8::', 64), InputError); // no prefix
  assert.throws(() => planSplit6('2001:db8::/64', 64), InputError); // same size
  assert.throws(() => planSplit6('2001:db8::/64', 48), InputError); // bigger
  assert.throws(() => planSplit6('2001:db8::/64', 129), InputError);
  assert.throws(() => planSplit6('not an address/48', 64), InputError);
});

test('parseNewPrefix and parseSubnetIndex validate their fields', () => {
  assert.equal(parseNewPrefix('/64'), 64);
  assert.equal(parseNewPrefix(' 56 '), 56);
  for (const bad of ['', 'abc', '0', '129', '6.4']) assert.throws(() => parseNewPrefix(bad), InputError, bad);
  const plan = planSplit6('2001:db8::/60', 64);
  assert.equal(parseSubnetIndex('', plan), 0n);
  assert.equal(parseSubnetIndex('15', plan), 15n);
  assert.throws(() => parseSubnetIndex('16', plan), InputError);
  assert.throws(() => parseSubnetIndex('-1', plan), InputError);
});
