import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError, formatIPv4, parseIPv4 } from '../js/lib/ipv4.js';
import {
  MAX_LISTED_SUBNETS,
  parseRequirements,
  planVlsm,
  prefixForHosts,
  splitNetwork,
  splitToCsv,
  toCsv,
  vlsmPlanToCsv,
} from '../js/lib/planner.js';

const ip = parseIPv4;

test('splitNetwork into 4 equal subnets', () => {
  const split = splitNetwork(ip('192.168.10.77'), 24, { count: 4 });
  assert.equal(split.newPrefix, 26);
  assert.equal(split.borrowedBits, 2);
  assert.equal(split.total, 4);
  assert.deepEqual(split.subnets.map((s) => s.cidr), [
    '192.168.10.0/26', '192.168.10.64/26', '192.168.10.128/26', '192.168.10.192/26',
  ]);
  assert.equal(split.subnets[3].usableHosts, 62);
  assert.equal(formatIPv4(split.subnets[3].broadcast), '192.168.10.255');
});

test('splitNetwork rounds a non power of two up', () => {
  const split = splitNetwork(ip('10.0.0.0'), 24, { count: 3 });
  assert.equal(split.total, 4);
  assert.equal(split.requested, 3);
  assert.equal(split.newPrefix, 26);
});

test('splitNetwork by new prefix, down to /32 and /31', () => {
  assert.equal(splitNetwork(ip('10.0.0.0'), 30, { newPrefix: 32 }).total, 4);
  const p2p = splitNetwork(ip('10.0.0.0'), 30, { newPrefix: 31 });
  assert.equal(p2p.subnets[0].usableHosts, 2);
  assert.equal(p2p.subnets[0].broadcast, null);
  assert.equal(splitNetwork(ip('10.0.0.0'), 24, { count: 1 }).newPrefix, 24);
});

test('splitNetwork of /0 into 2 halves', () => {
  const split = splitNetwork(0, 0, { count: 2 });
  assert.deepEqual(split.subnets.map((s) => s.cidr), ['0.0.0.0/1', '128.0.0.0/1']);
});

test('splitNetwork errors and truncation', () => {
  assert.throws(() => splitNetwork(ip('10.0.0.0'), 30, { count: 8 }), InputError);
  assert.throws(() => splitNetwork(ip('10.0.0.0'), 24, { count: 0 }), InputError);
  assert.throws(() => splitNetwork(ip('10.0.0.0'), 24, { newPrefix: 20 }), InputError);
  const big = splitNetwork(ip('10.0.0.0'), 8, { newPrefix: 30 });
  assert.equal(big.total, 4194304);
  assert.equal(big.subnets.length, MAX_LISTED_SUBNETS);
  assert.equal(big.truncated, true);
});

test('prefixForHosts uses hosts + 2 rounded up to a power of two', () => {
  assert.equal(prefixForHosts(1), 30);
  assert.equal(prefixForHosts(2), 30);
  assert.equal(prefixForHosts(3), 29);
  assert.equal(prefixForHosts(62), 26);
  assert.equal(prefixForHosts(63), 25);
  assert.equal(prefixForHosts(254), 24);
  assert.equal(prefixForHosts(255), 23);
  assert.throws(() => prefixForHosts(0), InputError);
});

test('parseRequirements reads several line formats', () => {
  assert.deepEqual(parseRequirements('Sales, 50\nIT: 20\n# comment\n\nGuests 100\n10'), [
    { name: 'Sales', hosts: 50 },
    { name: 'IT', hosts: 20 },
    { name: 'Guests', hosts: 100 },
    { name: 'Subnet 4', hosts: 10 },
  ]);
  assert.throws(() => parseRequirements(''), InputError);
  assert.throws(() => parseRequirements('Sales, lots'), InputError);
  assert.throws(() => parseRequirements('Sales, 0'), InputError);
});

test('planVlsm allocates largest first with no gaps (classic exam example)', () => {
  const plan = planVlsm(ip('192.168.1.0'), 24, [
    { name: 'A', hosts: 20 },
    { name: 'B', hosts: 100 },
    { name: 'C', hosts: 50 },
    { name: 'Link', hosts: 2 },
  ]);
  assert.deepEqual(
    plan.allocations.map((a) => [a.name, a.cidr]),
    [['B', '192.168.1.0/25'], ['C', '192.168.1.128/26'], ['A', '192.168.1.192/27'], ['Link', '192.168.1.224/30']],
  );
  assert.equal(plan.unallocated.length, 0);
  assert.deepEqual(plan.free.map((f) => f.cidr), ['192.168.1.228/30', '192.168.1.232/29', '192.168.1.240/28']);
  assert.equal(plan.usedAddresses, 228);
  assert.equal(plan.freeAddresses, 28);
  assert.equal(plan.allocations[0].unusedHosts, 26);
});

test('planVlsm reports subnets that do not fit and keeps going', () => {
  const plan = planVlsm(ip('10.0.0.0'), 26, [
    { name: 'Too big', hosts: 100 },
    { name: 'Fits', hosts: 30 },
    { name: 'Also fits', hosts: 10 },
  ]);
  assert.deepEqual(plan.unallocated.map((u) => u.name), ['Too big']);
  assert.deepEqual(plan.allocations.map((a) => a.cidr), ['10.0.0.0/27', '10.0.0.32/28']);
  assert.deepEqual(plan.free.map((f) => f.cidr), ['10.0.0.48/28']);
});

test('planVlsm can use the whole space exactly', () => {
  const plan = planVlsm(ip('10.0.0.0'), 24, [
    { name: 'x', hosts: 126 },
    { name: 'y', hosts: 126 },
  ]);
  assert.equal(plan.freeAddresses, 0);
  assert.deepEqual(plan.free, []);
});

test('CSV export escapes commas and quotes', () => {
  assert.equal(toCsv(['a', 'b'], [['x,y', 'say "hi"']]), 'a,b\r\n"x,y","say ""hi"""\r\n');
  const plan = planVlsm(ip('192.168.1.0'), 24, [{ name: 'Office, floor 1', hosts: 10 }]);
  const csv = vlsmPlanToCsv(plan);
  assert.match(csv, /^Name,Hosts needed,Network/);
  assert.match(csv, /"Office, floor 1",10,192\.168\.1\.0,\/28,255\.255\.255\.240/);
  assert.match(csv, /\(free\)/);
  const splitCsv = splitToCsv(splitNetwork(ip('10.0.0.0'), 30, { newPrefix: 31 }));
  assert.match(splitCsv, /1,10\.0\.0\.0,\/31,10\.0\.0\.0,10\.0\.0\.1,,2/);
});

test('CSV export neutralises cells that a spreadsheet would run as a formula', () => {
  assert.equal(
    toCsv(['a'], [['=1+1'], ['+1'], ['-1'], ['@SUM(A1)'], ['\tx'], [-5], ['ok']]),
    "a\r\n'=1+1\r\n'+1\r\n'-1\r\n'@SUM(A1)\r\n'\tx\r\n-5\r\nok\r\n",
  );
  assert.equal(toCsv(['a'], [['=HYPERLINK("x","y")']]), 'a\r\n"\'=HYPERLINK(""x"",""y"")"\r\n');
  const plan = planVlsm(ip('10.0.0.0'), 24, [{ name: '=cmd|x', hosts: 10 }]);
  assert.match(vlsmPlanToCsv(plan), /\r\n'=cmd\|x,10,10\.0\.0\.0/);
});
