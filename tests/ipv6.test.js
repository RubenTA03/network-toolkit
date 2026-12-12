import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import {
  analyzeIPv6,
  classifyIPv6,
  compressIPv6,
  describePrefix,
  eui64ToMac,
  expandIPv6,
  formatBigCount,
  isValidIPv6,
  parseIPv6,
  reverseDnsName6,
} from '../js/lib/ipv6.js';

const v = (text) => parseIPv6(text).value;

test('parseIPv6 handles the compressed forms', () => {
  assert.equal(v('::'), 0n);
  assert.equal(v('::1'), 1n);
  assert.equal(v('1::'), 1n << 112n);
  assert.equal(v('2001:DB8::1'), v('2001:0db8:0000:0000:0000:0000:0000:0001'));
  assert.equal(v('1:2:3:4:5:6:7::'), v('1:2:3:4:5:6:7:0'));
  assert.equal(v('::2:3:4:5:6:7:8'), v('0:2:3:4:5:6:7:8'));
  assert.equal(v('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff'), (1n << 128n) - 1n);
});

test('parseIPv6 reads prefix, zone, brackets and an IPv4 tail', () => {
  assert.deepEqual(parseIPv6('fe80::1%eth0'), { value: v('fe80::1'), prefix: null, zone: 'eth0' });
  assert.equal(parseIPv6('2001:db8::/32').prefix, 32);
  assert.equal(parseIPv6('[2001:db8::1]').value, v('2001:db8::1'));
  assert.equal(v('::ffff:192.0.2.1'), v('::ffff:c000:201'));
  assert.equal(v('64:ff9b::198.51.100.1').toString(16), '64ff9b0000000000000000c6336401');
});

test('parseIPv6 rejects invalid forms', () => {
  for (const bad of ['', '1::2::3', '12345::', '1:2:3:4:5:6:7', '1:2:3:4:5:6:7:8:9', 'g::1', ':::', '::1/129', '1:2:3:4:5:6:7:8::', '::ffff:300.1.1.1', '1.2.3.4::']) {
    assert.throws(() => parseIPv6(bad), InputError, bad);
  }
  assert.equal(isValidIPv6('::1'), true);
  assert.equal(isValidIPv6('hello'), false);
});

test('expandIPv6 gives 8 groups of 4 digits', () => {
  assert.equal(expandIPv6(v('2001:db8::1')), '2001:0db8:0000:0000:0000:0000:0000:0001');
  assert.equal(expandIPv6(0n), '0000:0000:0000:0000:0000:0000:0000:0000');
});

test('compressIPv6 follows RFC 5952', () => {
  assert.equal(compressIPv6(v('2001:0DB8:0000:0000:0000:0000:0000:0001')), '2001:db8::1');
  assert.equal(compressIPv6(0n), '::');
  assert.equal(compressIPv6(1n), '::1');
  // A single zero group is not compressed.
  assert.equal(compressIPv6(v('2001:db8:0:1:1:1:1:1')), '2001:db8:0:1:1:1:1:1');
  // Longest run wins; on a tie the first one wins.
  assert.equal(compressIPv6(v('2001:0:0:1:0:0:0:1')), '2001:0:0:1::1');
  assert.equal(compressIPv6(v('2001:db8:0:0:1:0:0:1')), '2001:db8::1:0:0:1');
  assert.equal(compressIPv6(v('1:0:0:0:0:0:0:0')), '1::');
  assert.equal(compressIPv6(v('::ffff:c000:201')), '::ffff:192.0.2.1');
});

test('describePrefix finds network, last address and size', () => {
  const info = describePrefix(v('2001:db8:abcd:12::99'), 48);
  assert.equal(compressIPv6(info.network), '2001:db8:abcd::');
  assert.equal(compressIPv6(info.last), '2001:db8:abcd:ffff:ffff:ffff:ffff:ffff');
  assert.equal(info.size, 1n << 80n);
  assert.equal(describePrefix(v('::1'), 0).size, 1n << 128n);
  assert.equal(describePrefix(v('::1'), 128).size, 1n);
  assert.equal(formatBigCount(1n << 64n), '18,446,744,073,709,551,616');
});

test('classifyIPv6 address types', () => {
  const cases = {
    '::': 'Unspecified',
    '::1': 'Loopback',
    '::ffff:10.0.0.1': 'IPv4-mapped',
    'fe80::1': 'Link-local',
    'fd12:3456::1': 'Unique local address (ULA)',
    'ff02::1': 'Multicast',
    '2001:db8::1': 'Documentation',
    '2a00:1450:4003::1': 'Global unicast',
    '2002:c000:0201::1': '6to4',
    '64:ff9b::1.2.3.4': 'NAT64 well-known prefix',
    '4000::1': 'Reserved / unassigned',
  };
  for (const [address, name] of Object.entries(cases)) assert.equal(classifyIPv6(v(address)).name, name, address);
  assert.equal(classifyIPv6(v('ff02::1')).multicastScope, 'link-local');
  assert.equal(classifyIPv6(v('ff0e::1')).multicastScope, 'global');
});

test('eui64ToMac recovers a MAC only when the interface ID is EUI-64', () => {
  assert.equal(eui64ToMac(v('fe80::21a:2bff:fe3c:4d5e')), '00:1a:2b:3c:4d:5e');
  assert.equal(eui64ToMac(v('fe80::1')), null);
});

test('reverse DNS name under ip6.arpa', () => {
  assert.equal(
    reverseDnsName6(v('2001:db8::1')),
    '1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa',
  );
});

test('analyzeIPv6 combines everything', () => {
  const r = analyzeIPv6('2001:DB8:0:0:8:800:200C:417A/64');
  assert.equal(r.compressed, '2001:db8::8:800:200c:417a');
  assert.equal(r.networkCompressed, '2001:db8::');
  assert.equal(r.type.name, 'Documentation');
  assert.equal(r.usedPrefix, 64);
  const mapped = analyzeIPv6('::ffff:203.0.113.9');
  assert.equal(mapped.embeddedIPv4, '203.0.113.9');
  assert.equal(mapped.usedPrefix, 128);
});
