import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import { describeMac, macToEui64, parseMac } from '../js/lib/mac.js';
import { CATEGORIES, PORTS } from '../js/lib/ports-data.js';
import { filterPorts, portRange } from '../js/lib/ports.js';

test('parseMac accepts the common notations', () => {
  const expected = [0x00, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e];
  for (const text of ['00:1a:2b:3c:4d:5e', '00-1A-2B-3C-4D-5E', '001a.2b3c.4d5e', '001A2B3C4D5E']) {
    assert.deepEqual(parseMac(text), expected, text);
  }
});

test('parseMac rejects bad input, including mixed separators', () => {
  for (const bad of ['', '00:1a:2b:3c:4d', '00:1a:2b:3c:4d:5g', '00:1a-2b:3c:4d:5e', '001a.2b3c4d5e', '00:1a:2b:3c:4d:5e:6f']) {
    assert.throws(() => parseMac(bad), InputError, bad);
  }
});

test('describeMac formats and flag bits', () => {
  const info = describeMac(parseMac('00:1a:2b:3c:4d:5e'));
  assert.equal(info.formats.hyphen, '00-1A-2B-3C-4D-5E');
  assert.equal(info.formats.cisco, '001a.2b3c.4d5e');
  assert.equal(info.oui, '00:1A:2B');
  assert.equal(info.isMulticast, false);
  assert.equal(info.isLocal, false);
  assert.equal(info.eui64, '021a:2bff:fe3c:4d5e');
  assert.equal(info.linkLocal, 'fe80::21a:2bff:fe3c:4d5e');

  assert.equal(describeMac(parseMac('ff:ff:ff:ff:ff:ff')).castType, 'Broadcast');
  assert.equal(describeMac(parseMac('01:00:5e:00:00:fb')).isMulticast, true);
  assert.equal(describeMac(parseMac('da:a1:19:00:00:01')).isLocal, true);
});

test('macToEui64 flips the U/L bit back and forth', () => {
  assert.equal(macToEui64(parseMac('02:00:00:00:00:00')), '0000:00ff:fe00:0000');
  assert.equal(describeMac(parseMac('02:00:00:00:00:00')).linkLocal, 'fe80::ff:fe00:0');
});

test('ports data is well formed and has no duplicates', () => {
  assert.ok(PORTS.length >= 60 && PORTS.length <= 90, `${PORTS.length} entries`);
  const keys = new Set();
  for (const entry of PORTS) {
    assert.ok(Number.isInteger(entry.port) && entry.port >= 0 && entry.port <= 65535);
    assert.ok(['TCP', 'UDP', 'TCP/UDP'].includes(entry.protocols), `${entry.port} protocols`);
    assert.ok(CATEGORIES.includes(entry.category), `${entry.port} category ${entry.category}`);
    assert.ok(entry.service && entry.description);
    assert.ok(!keys.has(entry.port), `duplicate ${entry.port}`);
    keys.add(entry.port);
  }
  // Sorted by port so the table reads naturally.
  assert.deepEqual([...PORTS].sort((a, b) => a.port - b.port), PORTS);
});

test('filterPorts by number, range, text, protocol, category and security', () => {
  assert.deepEqual(filterPorts({ query: '22' }).map((p) => p.service), ['SSH / SFTP / SCP']);
  assert.deepEqual(filterPorts({ query: '20-23' }).map((p) => p.port), [20, 21, 22, 23]);
  assert.ok(filterPorts({ query: 'remote desktop' }).some((p) => p.port === 3389));
  assert.ok(filterPorts({ query: 'DNS' }).some((p) => p.port === 53));
  assert.ok(filterPorts({ protocol: 'UDP' }).every((p) => p.protocols.includes('UDP')));
  assert.ok(filterPorts({ protocol: 'TCP' }).every((p) => p.protocols.includes('TCP')));
  assert.ok(filterPorts({ category: 'Email' }).every((p) => p.category === 'Email'));
  assert.ok(filterPorts({ securityOnly: true }).every((p) => p.security));
  assert.deepEqual(filterPorts({ query: '9999' }), []);
  assert.deepEqual(filterPorts({ query: 'zzzz nothing' }), []);
});

test('portRange names the IANA ranges', () => {
  assert.equal(portRange(0).name, 'Well-known');
  assert.equal(portRange(1023).name, 'Well-known');
  assert.equal(portRange(1024).name, 'Registered');
  assert.equal(portRange(49151).name, 'Registered');
  assert.equal(portRange(49152).name, 'Dynamic / ephemeral');
  assert.equal(portRange(65535).name, 'Dynamic / ephemeral');
  assert.equal(portRange(65536), null);
});
