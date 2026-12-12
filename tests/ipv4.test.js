import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  InputError,
  addressClass,
  classifyIPv4,
  describeSubnet,
  formatIPv4,
  maskToPrefix,
  parseAnyIPv4Notation,
  parseCidr,
  parseIPv4,
  parseMaskOrPrefix,
  prefixToMask,
  reverseDnsName,
  toDottedBinary,
  toHex,
  usableHostCount,
} from '../js/lib/ipv4.js';

const ip = parseIPv4;

test('parseIPv4 and formatIPv4 round-trip, including the extremes', () => {
  assert.equal(ip('0.0.0.0'), 0);
  assert.equal(ip('255.255.255.255'), 4294967295);
  assert.equal(ip('192.168.1.10'), 3232235786);
  assert.equal(formatIPv4(4294967295), '255.255.255.255');
  assert.equal(formatIPv4(ip(' 10.20.30.40 ')), '10.20.30.40');
});

test('parseIPv4 rejects invalid input with an InputError', () => {
  for (const bad of ['', '1.2.3', '1.2.3.4.5', '256.1.1.1', '1.2.3.-1', 'a.b.c.d', '010.0.0.1', '1..2.3', '1.2.3.4/24', null]) {
    assert.throws(() => ip(bad), InputError, `should reject ${bad}`);
  }
});

test('prefixToMask handles /0 and /32 (shift-by-32 pitfall)', () => {
  assert.equal(prefixToMask(0), 0);
  assert.equal(formatIPv4(prefixToMask(1)), '128.0.0.0');
  assert.equal(formatIPv4(prefixToMask(24)), '255.255.255.0');
  assert.equal(formatIPv4(prefixToMask(31)), '255.255.255.254');
  assert.equal(prefixToMask(32), 4294967295);
  assert.throws(() => prefixToMask(33), RangeError);
});

test('maskToPrefix accepts contiguous masks only', () => {
  assert.equal(maskToPrefix(ip('255.255.255.0')), 24);
  assert.equal(maskToPrefix(ip('255.255.240.0')), 20);
  assert.equal(maskToPrefix(0), 0);
  assert.equal(maskToPrefix(ip('255.255.255.255')), 32);
  assert.throws(() => maskToPrefix(ip('255.0.255.0')), InputError);
  assert.throws(() => maskToPrefix(ip('255.255.255.1')), InputError);
  for (let prefix = 0; prefix <= 32; prefix += 1) assert.equal(maskToPrefix(prefixToMask(prefix)), prefix);
});

test('parseMaskOrPrefix and parseCidr accept the usual notations', () => {
  assert.equal(parseMaskOrPrefix('/26'), 26);
  assert.equal(parseMaskOrPrefix('255.255.255.192'), 26);
  assert.deepEqual(parseCidr('10.0.0.5/8'), { address: ip('10.0.0.5'), prefix: 8 });
  assert.deepEqual(parseCidr('10.0.0.5 255.255.0.0'), { address: ip('10.0.0.5'), prefix: 16 });
  assert.deepEqual(parseCidr('10.0.0.5/255.255.255.252'), { address: ip('10.0.0.5'), prefix: 30 });
  assert.deepEqual(parseCidr('10.0.0.5', { defaultPrefix: 32 }), { address: ip('10.0.0.5'), prefix: 32 });
  assert.throws(() => parseCidr('10.0.0.5'), InputError);
  assert.throws(() => parseCidr('10.0.0.5/33'), InputError);
  assert.throws(() => parseCidr('10.0.0.5/abc'), InputError);
});

test('describeSubnet for a typical /24', () => {
  const s = describeSubnet(ip('192.168.1.130'), 24);
  assert.equal(formatIPv4(s.network), '192.168.1.0');
  assert.equal(formatIPv4(s.broadcast), '192.168.1.255');
  assert.equal(formatIPv4(s.firstHost), '192.168.1.1');
  assert.equal(formatIPv4(s.lastHost), '192.168.1.254');
  assert.equal(formatIPv4(s.wildcard), '0.0.0.255');
  assert.equal(s.usableHosts, 254);
  assert.equal(s.totalAddresses, 256);
  assert.equal(s.ipClass, 'C');
  assert.equal(s.role, 'host');
  assert.equal(s.classification.scope, 'private');
});

test('describeSubnet for a non-octet boundary (/27) and network/broadcast roles', () => {
  const s = describeSubnet(ip('172.16.5.70'), 27);
  assert.equal(formatIPv4(s.network), '172.16.5.64');
  assert.equal(formatIPv4(s.broadcast), '172.16.5.95');
  assert.equal(s.usableHosts, 30);
  assert.equal(describeSubnet(ip('172.16.5.64'), 27).role, 'network');
  assert.equal(describeSubnet(ip('172.16.5.95'), 27).role, 'broadcast');
});

test('describeSubnet /0 covers the whole IPv4 space', () => {
  const s = describeSubnet(ip('8.8.8.8'), 0);
  assert.equal(s.network, 0);
  assert.equal(s.broadcast, 4294967295);
  assert.equal(s.totalAddresses, 4294967296);
  assert.equal(s.usableHosts, 4294967294);
  assert.equal(formatIPv4(s.mask), '0.0.0.0');
  assert.equal(formatIPv4(s.wildcard), '255.255.255.255');
});

test('describeSubnet /31 follows RFC 3021 (two hosts, no broadcast)', () => {
  const s = describeSubnet(ip('10.0.0.1'), 31);
  assert.equal(formatIPv4(s.network), '10.0.0.0');
  assert.equal(s.broadcast, null);
  assert.equal(formatIPv4(s.firstHost), '10.0.0.0');
  assert.equal(formatIPv4(s.lastHost), '10.0.0.1');
  assert.equal(s.usableHosts, 2);
  assert.equal(s.role, 'host');
});

test('describeSubnet /32 is a single host', () => {
  const s = describeSubnet(ip('255.255.255.255'), 32);
  assert.equal(s.firstHost, s.lastHost);
  assert.equal(s.usableHosts, 1);
  assert.equal(s.totalAddresses, 1);
  assert.equal(s.broadcast, null);
});

test('usableHostCount for edge prefixes', () => {
  assert.equal(usableHostCount(30), 2);
  assert.equal(usableHostCount(31), 2);
  assert.equal(usableHostCount(32), 1);
  assert.equal(usableHostCount(8), 16777214);
});

test('addressClass boundaries', () => {
  assert.equal(addressClass(ip('127.255.255.255')), 'A');
  assert.equal(addressClass(ip('128.0.0.0')), 'B');
  assert.equal(addressClass(ip('191.255.255.255')), 'B');
  assert.equal(addressClass(ip('192.0.0.0')), 'C');
  assert.equal(addressClass(ip('224.0.0.1')), 'D');
  assert.equal(addressClass(ip('240.0.0.1')), 'E');
});

test('classifyIPv4 detects special ranges', () => {
  const cases = {
    '10.1.2.3': 'Private (RFC 1918)',
    '172.31.255.255': 'Private (RFC 1918)',
    '192.168.0.1': 'Private (RFC 1918)',
    '100.64.0.1': 'Shared address space / CGNAT (RFC 6598)',
    '127.0.0.1': 'Loopback (RFC 1122)',
    '169.254.10.20': 'Link-local / APIPA (RFC 3927)',
    '224.0.0.251': 'Multicast (RFC 5771)',
    '198.51.100.7': 'Documentation TEST-NET-2 (RFC 5737)',
    '255.255.255.255': 'Limited broadcast (RFC 919)',
    '0.0.0.0': 'This network',
  };
  for (const [address, name] of Object.entries(cases)) assert.equal(classifyIPv4(ip(address)).name, name, address);
  // Just outside the ranges
  assert.equal(classifyIPv4(ip('172.32.0.1')).scope, 'public');
  assert.equal(classifyIPv4(ip('100.128.0.1')).scope, 'public');
  assert.equal(classifyIPv4(ip('8.8.8.8')).scope, 'public');
});

test('binary, hex and reverse DNS formats', () => {
  assert.equal(toDottedBinary(ip('192.168.1.10')), '11000000.10101000.00000001.00001010');
  assert.equal(toHex(ip('192.168.1.10')), '0xC0A8010A');
  assert.equal(toHex(0), '0x00000000');
  assert.equal(reverseDnsName(ip('192.168.1.10')), '10.1.168.192.in-addr.arpa');
});

test('parseAnyIPv4Notation understands decimal, integer, hex and binary', () => {
  const expected = ip('192.168.1.10');
  assert.equal(parseAnyIPv4Notation('192.168.1.10'), expected);
  assert.equal(parseAnyIPv4Notation('3232235786'), expected);
  assert.equal(parseAnyIPv4Notation('0xc0a8010a'), expected);
  assert.equal(parseAnyIPv4Notation('11000000.10101000.00000001.00001010'), expected);
  assert.equal(parseAnyIPv4Notation('11000000101010000000000100001010'), expected);
  assert.equal(parseAnyIPv4Notation('0'), 0);
  assert.throws(() => parseAnyIPv4Notation('4294967296'), InputError);
  assert.throws(() => parseAnyIPv4Notation('0x1FFFFFFFF'), InputError);
  assert.throws(() => parseAnyIPv4Notation('hello'), InputError);
});
