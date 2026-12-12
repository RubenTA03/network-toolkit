// View: email header analyser. Everything stays in the browser: nothing in the URL or in Recent.
import { analyzeHeaders, formatDelay } from '../lib/mail-headers.js';
import { plural, t } from '../lib/i18n.js';
import { badge, exampleButtons, h, render, reportInputError, resultItem, setFieldError } from '../ui/dom.js';
import { findingsList } from '../ui/findings.js';

const $ = (id) => document.getElementById(id);
const RESULT_BADGE = { pass: 'ok', fail: 'danger', softfail: 'danger', permerror: 'danger', temperror: 'special', neutral: 'neutral', none: 'neutral' };

// Made-up messages: reserved example domains and documentation address ranges only.
const SAMPLE_OK = `Return-Path: <ana@example.org>
Received: from mail.example.org (mail.example.org [203.0.113.25])
 by mx.example.com with ESMTPS id 4f2a91c;
 Mon, 02 Nov 2026 09:15:07 +0100
Authentication-Results: mx.example.com;
 spf=pass smtp.mailfrom=example.org;
 dkim=pass header.d=example.org header.s=mail2026;
 dmarc=pass header.from=example.org
Received: from laptop-ana.example.org (laptop-ana.example.org [198.51.100.14])
 by mail.example.org with ESMTPSA id 9c1d22;
 Mon, 02 Nov 2026 08:15:04 +0000
From: Ana Soto <ana@example.org>
To: support@example.com
Subject: Printer on the second floor is offline
Date: Mon, 02 Nov 2026 09:15:02 +0100
Message-ID: <20261102081502.9c1d22@example.org>`;

const SAMPLE_BAD = `Return-Path: <bounce-7731@bulk.sender.example>
Received: from relay7.sender.example (relay7.sender.example [203.0.113.99])
 by mx.example.com with ESMTP id 77ab3e;
 Tue, 03 Nov 2026 03:42:55 +0100
Authentication-Results: mx.example.com;
 spf=softfail smtp.mailfrom=bulk.sender.example;
 dkim=none;
 dmarc=fail header.from=bank.example
Received: from unknown (HELO pc-204) ([192.0.2.204])
 by relay7.sender.example with SMTP id 51c0aa;
 Tue, 03 Nov 2026 02:31:10 +0000
From: "Bank Security Team" <alerts@bank.example>
Reply-To: verify.account@freemail.example
To: support@example.com
Subject: Your account will be suspended today
Date: Tue, 03 Nov 2026 02:31:02 +0000
Message-ID: <51c0aa@pc-204>`;

let input;

export const headersView = {
  id: 'headers',
  title: 'Email headers',

  init() {
    input = $('headers-input');
    $('headers-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run('commit');
    });
    $('headers-clear').addEventListener('click', () => {
      input.value = '';
      setFieldError(input, null);
      clear();
      input.focus();
    });
    exampleButtons($('headers-examples'), [
      { label: t('Normal message'), text: SAMPLE_OK },
      { label: t('Suspicious message'), text: SAMPLE_BAD },
    ], (example) => {
      input.value = example.text;
      run('commit');
    });
  },

  // Nothing comes from the URL; whatever is in the box stays there while the page is open.
  load() {
    if (input.value.trim()) run('load');
  },
};

function clear() {
  render($('headers-results'));
  $('headers-summary').textContent = '';
}

function run(mode) {
  let result;
  try {
    result = analyzeHeaders(input.value);
  } catch (error) {
    if (reportInputError(input, error, mode)) clear();
    return;
  }
  setFieldError(input, null);
  show(result);
}

function authItem(label, check, note) {
  const result = check?.result ?? null;
  return resultItem(label, result ?? '', {
    copy: false, mono: false, note,
    valueNode: h('span', {},
      badge(result ?? t('not present'), RESULT_BADGE[result] ?? 'neutral'),
      check?.domain ? ` ${check.domain}` : ''),
  });
}

function show(result) {
  const { summary, route, auth } = result;
  const warnings = result.findings.filter((finding) => finding.level === 'warning').length;
  const hops = plural(route.hops.length, '{n} hop', '{n} hops');
  $('headers-summary').textContent = warnings === 0
    ? t('{headers} headers read, {hops}. Nothing suspicious found.', { headers: result.headerCount, hops })
    : plural(warnings, '{headers} headers read, {hops}. {n} point to review.', '{headers} headers read, {hops}. {n} points to review.', { headers: result.headerCount, hops });

  const routeTitle = t('Route, from sender to recipient');
  const field = (label, value) => value && resultItem(label, value, { wide: value.length > 40 });
  render($('headers-results'),
    findingsList(result.findings, t('Result')),
    h('dl', { class: 'results-grid panel' },
      field(t('From'), summary.from),
      field(t('To'), summary.to),
      field(t('Subject'), summary.subject),
      field(t('Date'), summary.date),
      field(t('Return-Path (bounce address)'), summary.returnPath),
      field(t('Reply-To'), summary.replyTo),
      field(t('Message-ID'), summary.messageId),
      result.originIp && resultItem(t('First IP address in the route'), result.originIp, { note: t('Taken from the oldest Received header, which the sender could have forged.') }),
    ),
    h('dl', { class: 'results-grid panel' },
      authItem('SPF', auth.spf, t('Was the sending server allowed by the domain of the bounce address?')),
      authItem('DKIM', auth.dkim, t('Is the signature of the message valid for the signing domain?')),
      authItem('DMARC', auth.dmarc, t('Does SPF or DKIM match the domain shown in From?')),
      auth.server && resultItem(t('Checked by'), auth.server, { copy: false, note: t('Only the top Authentication-Results header counts: the ones below can be forged.') }),
    ),
    route.hops.length > 0 && h('section', { class: 'panel record-panel', attrs: { 'aria-label': routeTitle } },
      h('h2', { class: 'section-title', text: routeTitle }),
      h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': routeTitle } },
        h('table', { class: 'data-table route-table card-table' },
          h('thead', {}, h('tr', {},
            h('th', { attrs: { scope: 'col' }, text: '#' }),
            h('th', { attrs: { scope: 'col' }, text: t('Sent by') }),
            h('th', { attrs: { scope: 'col' }, text: t('Received by') }),
            h('th', { attrs: { scope: 'col' }, text: t('Protocol') }),
            h('th', { attrs: { scope: 'col' }, text: t('Time (UTC)') }),
            h('th', { attrs: { scope: 'col' }, text: t('Delay') }))),
          h('tbody', {}, route.hops.map((hop, i) => h('tr', {},
            h('td', { class: 'mono num', attrs: { 'data-label': '#' }, text: String(i + 1) }),
            h('td', { class: 'mono', attrs: { 'data-label': t('Sent by') }, text: [hop.from, hop.ip && `[${hop.ip}]`].filter(Boolean).join(' ') || '—' }),
            h('td', { class: 'mono', attrs: { 'data-label': t('Received by') }, text: hop.by ?? '—' }),
            h('td', { class: 'mono', attrs: { 'data-label': t('Protocol') }, text: hop.protocol ?? '—' }),
            h('td', { class: 'mono', attrs: { 'data-label': t('Time (UTC)') }, text: hop.time === null ? (hop.dateText || '—') : new Date(hop.time).toISOString().replace('T', ' ').slice(0, 19) }),
            h('td', { class: 'mono', attrs: { 'data-label': t('Delay') }, text: hop.delay === null ? '—' : formatDelay(hop.delay) })))))),
      route.totalSeconds !== null && h('p', { class: 'result-note', text: t('Total time in transit: {time}.', { time: formatDelay(route.totalSeconds) }) })),
  );
}
