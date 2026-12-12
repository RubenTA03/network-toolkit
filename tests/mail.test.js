import { test } from 'node:test';
import assert from 'node:assert/strict';
import { InputError } from '../js/lib/ipv4.js';
import {
  analyzeHeaders, decodeEncodedWords, extractAddress, formatDelay, headerValues, parseAuthentication,
  parseHeaders, parseReceived, parseRoute, relatedDomains,
} from '../js/lib/mail-headers.js';
import { assessMail, mailDomain, parseDkim, parseDmarc, parseMx, parseSelector, parseSpf } from '../js/lib/mail-dns.js';

// Made-up message: example domains and documentation IP ranges only.
const SAMPLE = [
  'Return-Path: <bounce@mailer.example.net>',
  'Received: from mx.example.org (mx.example.org [203.0.113.7])',
  '\tby inbox.example.com with ESMTPS id abc123;',
  '\tTue, 03 Nov 2026 10:00:42 +0100 (CET)',
  'Authentication-Results: inbox.example.com;',
  ' spf=pass smtp.mailfrom=mailer.example.net;',
  ' dkim=pass header.d=example.org; dmarc=fail header.from=example.org',
  'Authentication-Results: forged.example; spf=pass; dkim=pass; dmarc=pass',
  'Received: from app01.internal (app01.internal [198.51.100.20])',
  ' by mx.example.org with ESMTP id xyz789; Tue, 03 Nov 2026 09:00:30 +0000',
  'From: =?UTF-8?B?UnViw6lu?= <ruben@example.org>',
  'Reply-To: someone@other.example',
  'To: <ana@example.com>',
  'Subject: =?iso-8859-1?Q?Reuni=F3n_del_martes?=',
  'Date: Tue, 03 Nov 2026 09:00:25 +0000',
  'Message-ID: <1@example.org>',
  '',
  'Body: this line is not a header',
].join('\r\n');

test('parseHeaders unfolds continuation lines and stops at the body', () => {
  const headers = parseHeaders(SAMPLE);
  assert.equal(headers.length, 11);
  assert.equal(headerValues(headers, 'received').length, 2);
  assert.match(headerValues(headers, 'Received')[0], /by inbox\.example\.com with ESMTPS id abc123; Tue, 03 Nov/);
  assert.equal(headerValues(headers, 'Body').length, 0);
});

test('parseHeaders rejects empty, huge or header-less text', () => {
  assert.throws(() => parseHeaders('   '), InputError);
  assert.throws(() => parseHeaders('just a sentence without colon'), InputError);
  assert.throws(() => parseHeaders(`X: ${'a'.repeat(200_001)}`), InputError);
});

test('decodeEncodedWords handles base64, quoted-printable and bad data', () => {
  assert.equal(decodeEncodedWords('=?UTF-8?B?UnViw6lu?= <r@example.org>'), 'Rubén <r@example.org>');
  assert.equal(decodeEncodedWords('=?iso-8859-1?Q?Reuni=F3n_del_martes?='), 'Reunión del martes');
  assert.equal(decodeEncodedWords('=?UTF-8?Q?a?= =?UTF-8?Q?b?='), 'ab');
  assert.equal(decodeEncodedWords('=?no-such-charset?B?QQ==?='), '=?no-such-charset?B?QQ==?=');
  assert.equal(decodeEncodedWords('plain text'), 'plain text');
});

test('extractAddress and relatedDomains', () => {
  assert.deepEqual(extractAddress('Ana <Ana@Example.COM>'), { address: 'ana@example.com', domain: 'example.com' });
  assert.deepEqual(extractAddress('bob@mail.example.org'), { address: 'bob@mail.example.org', domain: 'mail.example.org' });
  assert.equal(extractAddress('no address here'), null);
  assert.equal(relatedDomains('example.org', 'mail.example.org'), true);
  assert.equal(relatedDomains('example.org', 'example.org'), true);
  assert.equal(relatedDomains('example.org', 'badexample.org'), false);
  assert.equal(relatedDomains('example.org', null), false);
});

test('parseReceived reads servers, protocol, IP and date', () => {
  const hop = parseReceived('from mx.example.org (mx.example.org [203.0.113.7]) by inbox.example.com with ESMTPS id abc123; Tue, 03 Nov 2026 10:00:42 +0100 (CET)');
  assert.equal(hop.from, 'mx.example.org');
  assert.equal(hop.by, 'inbox.example.com');
  assert.equal(hop.protocol, 'ESMTPS');
  assert.equal(hop.ip, '203.0.113.7');
  assert.equal(hop.time, Date.UTC(2026, 10, 3, 9, 0, 42));
  assert.equal(parseReceived('from a ([IPv6:2001:db8::1]) by b; nonsense').ip, '2001:db8::1');
  assert.equal(parseReceived('by b with HTTP').time, null);
});

test('parseRoute orders the hops as travelled and measures the delays', () => {
  const route = parseRoute(parseHeaders(SAMPLE));
  assert.deepEqual(route.hops.map((hop) => hop.by), ['mx.example.org', 'inbox.example.com']);
  assert.equal(route.hops[0].delay, null);
  assert.equal(route.hops[1].delay, 12);
  assert.equal(route.totalSeconds, 12);
});

test('parseAuthentication trusts only the top Authentication-Results', () => {
  const auth = parseAuthentication(parseHeaders(SAMPLE));
  assert.equal(auth.server, 'inbox.example.com');
  assert.deepEqual(auth.spf, { result: 'pass', domain: 'mailer.example.net' });
  assert.deepEqual(auth.dkim, { result: 'pass', domain: 'example.org' });
  assert.equal(auth.dmarc.result, 'fail');
  assert.equal(auth.extraResults, 1);
});

test('parseAuthentication falls back to Received-SPF', () => {
  const auth = parseAuthentication(parseHeaders('Received-SPF: SoftFail (domain of x does not designate)\nFrom: a@example.org'));
  assert.equal(auth.hasResults, false);
  assert.equal(auth.spf.result, 'softfail');
  assert.equal(auth.dkim, null);
});

test('analyzeHeaders summarises the message and flags what deserves a look', () => {
  const result = analyzeHeaders(SAMPLE);
  assert.equal(result.summary.from, 'Rubén <ruben@example.org>');
  assert.equal(result.summary.subject, 'Reunión del martes');
  assert.equal(result.originIp, '198.51.100.20');
  const levels = result.findings.map((f) => f.level);
  assert.equal(levels.filter((l) => l === 'ok').length, 2); // SPF and DKIM
  assert.ok(result.findings.some((f) => f.level === 'warning' && /DMARC/.test(f.text)));
  assert.ok(result.findings.some((f) => f.level === 'warning' && /other\.example/.test(f.text))); // Reply-To
  assert.ok(result.findings.some((f) => f.level === 'info' && /mailer\.example\.net/.test(f.text))); // Return-Path
});

test('analyzeHeaders works with minimal headers', () => {
  const result = analyzeHeaders('From: a@example.org\nSubject: hi');
  assert.equal(result.route.hops.length, 0);
  assert.equal(result.originIp, null);
  assert.ok(result.findings.every((f) => f.level === 'info'));
});

test('formatDelay', () => {
  assert.equal(formatDelay(0), '0 s');
  assert.equal(formatDelay(95), '1 min 35 s');
  assert.equal(formatDelay(4000), '1 h 6 min');
  assert.equal(formatDelay(-3), '-3 s');
  assert.equal(formatDelay(null), '');
});

test('mailDomain and parseSelector', () => {
  assert.equal(mailDomain('Ana@Example.com'), 'example.com');
  assert.equal(mailDomain('https://example.org/contact'), 'example.org');
  assert.throws(() => mailDomain(''), InputError);
  assert.throws(() => mailDomain('user@'), InputError);
  assert.equal(parseSelector(''), null);
  assert.equal(parseSelector(' Selector1 '), 'selector1');
  assert.throws(() => parseSelector('bad selector!'), InputError);
});

const mxAnswer = (priority, exchange) => ({ type: 'MX', ttl: 300, fields: { priority: String(priority), exchange } });

test('parseMx sorts by priority and detects the null MX', () => {
  const mx = parseMx([mxAnswer(20, 'b.example.com.'), mxAnswer(10, 'a.example.com.'), { type: 'CNAME', fields: null }]);
  assert.deepEqual(mx.records.map((r) => r.host), ['a.example.com', 'b.example.com']);
  assert.equal(mx.nullMx, false);
  assert.deepEqual(parseMx([mxAnswer(0, '.')]), { records: [], nullMx: true });
});

test('parseSpf splits the terms and counts DNS lookups', () => {
  const spf = parseSpf('v=spf1 ip4:192.0.2.0/24 include:_spf.example.net a mx ~all');
  assert.equal(spf.all, '~');
  assert.deepEqual(spf.includes, ['_spf.example.net']);
  assert.equal(spf.lookups, 3);
  assert.equal(spf.terms[0].type, 'ip4');
  assert.equal(spf.terms[0].value, '192.0.2.0/24');
  assert.equal(parseSpf('v=spf1 redirect=_spf.example.net').redirect, '_spf.example.net');
  assert.equal(parseSpf('v=spf1 -all').all, '-');
  assert.equal(parseSpf('google-site-verification=abc'), null);
});

test('parseDmarc and parseDkim read their tags', () => {
  const dmarc = parseDmarc('v=DMARC1; p=quarantine; pct=50; rua=mailto:d@example.com');
  assert.equal(dmarc.policy, 'quarantine');
  assert.equal(dmarc.percent, 50);
  assert.equal(dmarc.reports, 'mailto:d@example.com');
  assert.equal(parseDmarc('v=DMARC1; p=reject').percent, 100);
  assert.equal(parseDmarc('v=spf1 -all'), null);
  assert.deepEqual(parseDkim('v=DKIM1; k=rsa; p=MIIBIjANBg'), { keyType: 'rsa', revoked: false, keyLength: 10 });
  assert.equal(parseDkim('v=DKIM1; p=').revoked, true);
  assert.equal(parseDkim('unrelated text'), null);
});

test('assessMail approves a well configured domain', () => {
  const result = assessMail({
    domain: 'example.com',
    mxAnswers: [mxAnswer(10, 'a.example.com.'), mxAnswer(20, 'b.example.com.')],
    txt: ['other=1', 'v=spf1 include:_spf.example.net -all'],
    dmarcTxt: ['v=DMARC1; p=reject; rua=mailto:d@example.com'],
    dkimTxt: ['v=DKIM1; k=rsa; p=MIIB'],
    selector: 's1',
  });
  assert.ok(result.findings.every((f) => f.level === 'ok'), JSON.stringify(result.findings));
  assert.equal(result.findings.length, 4);
  assert.equal(result.dmarc.policy, 'reject');
});

test('assessMail warns about missing or dangerous records', () => {
  const result = assessMail({ domain: 'example.com', mxAnswers: [], txt: [], dmarcTxt: [], dkimTxt: [], selector: 'nope' });
  assert.equal(result.findings.filter((f) => f.level === 'warning').length, 4);
  assert.equal(result.spf, null);

  const open = assessMail({
    domain: 'example.com',
    mxAnswers: [mxAnswer(10, 'a.example.com.')],
    txt: ['v=spf1 +all', 'v=spf1 -all'],
    dmarcTxt: ['v=DMARC1; p=none'],
  });
  const warnings = open.findings.filter((f) => f.level === 'warning').map((f) => f.text).join(' ');
  assert.match(warnings, /\+all/);
  assert.match(warnings, /2 SPF records/);
  assert.equal(open.dkim, null);
  assert.ok(open.findings.some((f) => f.level === 'info' && /none/.test(f.text)));
});

test('assessMail flags an SPF record over the 10 lookup limit', () => {
  const includes = Array.from({ length: 11 }, (_, i) => `include:s${i}.example.net`).join(' ');
  const result = assessMail({ domain: 'example.com', mxAnswers: [mxAnswer(0, '.')], txt: [`v=spf1 ${includes} ~all`], dmarcTxt: [] });
  assert.ok(result.findings.some((f) => f.level === 'warning' && /11 DNS lookups/.test(f.text)));
  assert.equal(result.mx.nullMx, true);
});
