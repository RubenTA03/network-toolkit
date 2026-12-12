// View: MX, SPF, DMARC and DKIM check of a domain, using DNS over HTTPS.
import { lookup } from '../lib/dns.js';
import { assessMail, mailDomain, parseSelector } from '../lib/mail-dns.js';
import { plural, t } from '../lib/i18n.js';
import { badge, callout, exampleButtons, h, render, reportInputError, resultItem, setFieldError } from '../ui/dom.js';
import { findingsList } from '../ui/findings.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['gmail.com', 'github.com', 'wikipedia.org', 'example.com'];
const NXDOMAIN = 3;
const POLICY_BADGE = { reject: 'ok', quarantine: 'ok', none: 'special' };

let ctx;
let domainInput;
let selectorInput;
let lookupId = 0;

export const mailView = {
  id: 'mail',
  title: 'Mail DNS check',

  init(context) {
    ctx = context;
    domainInput = $('mail-domain');
    selectorInput = $('mail-selector');
    $('mail-form').addEventListener('submit', (event) => {
      event.preventDefault();
      run(true);
    });
    exampleButtons($('mail-examples'), EXAMPLES, (example) => {
      domainInput.value = example;
      selectorInput.value = '';
      run(true);
    });
  },

  // A lookup contacts an external resolver, so it only runs when the URL names a domain
  // (a link someone shared or a Recent entry) or when the user presses Check.
  load(params) {
    lookupId += 1;
    domainInput.value = params.get('domain') ?? '';
    selectorInput.value = params.get('selector') ?? '';
    setFieldError(domainInput, null);
    setFieldError(selectorInput, null);
    if (domainInput.value) run(false);
    else {
      render($('mail-results'));
      $('mail-summary').textContent = '';
    }
  },
};

function validate() {
  let field = domainInput;
  try {
    const domain = mailDomain(domainInput.value);
    setFieldError(domainInput, null);
    field = selectorInput;
    const selector = parseSelector(selectorInput.value);
    setFieldError(selectorInput, null);
    return { domain, selector };
  } catch (error) {
    reportInputError(field, error, 'commit');
    return null;
  }
}

const texts = (result) => result.answers.filter((answer) => answer.type === 'TXT').map((answer) => answer.text);

async function run(save) {
  const query = validate();
  const results = $('mail-results');
  if (!query) {
    render(results);
    $('mail-summary').textContent = '';
    return;
  }
  const { domain, selector } = query;
  const id = ++lookupId;
  const button = $('mail-submit');
  ctx.updateUrl({ domain, selector: selector ?? undefined });
  if (save) ctx.remember(selector ? `${domain} · DKIM ${selector}` : domain);

  results.setAttribute('aria-busy', 'true');
  button.disabled = true;
  render(results, h('p', { class: 'loading', text: t('Asking for the mail records of {domain}…', { domain }) }));
  $('mail-summary').textContent = t('Checking {domain}…', { domain });

  try {
    const [mx, txt, dmarc, dkim] = await Promise.all([
      lookup(domain, 'MX'),
      lookup(domain, 'TXT'),
      lookup(`_dmarc.${domain}`, 'TXT'),
      selector ? lookup(`${selector}._domainkey.${domain}`, 'TXT') : null,
    ]);
    if (id !== lookupId) return;
    if (mx.status === NXDOMAIN) {
      $('mail-summary').textContent = t('{domain} does not exist.', { domain });
      render(results, callout(t('The resolver answered NXDOMAIN: the domain {domain} is not registered or has no DNS. Check the spelling.', { domain }), 'error'));
      return;
    }
    const report = assessMail({ domain, mxAnswers: mx.answers, txt: texts(txt), dmarcTxt: texts(dmarc), dkimTxt: dkim ? texts(dkim) : null, selector });
    show(report, mx.provider);
  } catch (error) {
    if (id !== lookupId) return;
    if (error?.name !== 'DnsError') throw error;
    $('mail-summary').textContent = t('The check could not be completed.');
    render(results, callout(error.message, 'error'));
  } finally {
    if (id === lookupId) {
      results.setAttribute('aria-busy', 'false');
      button.disabled = false;
    }
  }
}

function recordPanel(title, text, ...items) {
  return h('section', { class: 'panel record-panel', attrs: { 'aria-label': title } },
    h('h2', { class: 'section-title', text: title }),
    text
      ? h('dl', { class: 'results-grid' }, resultItem(t('Record'), text, { wide: true }), items)
      : h('p', { class: 'empty-note', text: t('No record found.') }));
}

function show(report, provider) {
  const warnings = report.findings.filter((finding) => finding.level === 'warning').length;
  $('mail-summary').textContent = warnings === 0
    ? t('{domain}: no problems found in its mail records.', { domain: report.domain })
    : plural(warnings, '{domain}: {n} point to review.', '{domain}: {n} points to review.', { domain: report.domain });

  const { mx, spf, dmarc, dkim } = report;
  const mxTitle = t('MX: servers that receive the mail');
  render($('mail-results'),
    findingsList(report.findings, t('Result')),
    h('section', { class: 'panel record-panel', attrs: { 'aria-label': mxTitle } },
      h('h2', { class: 'section-title', text: mxTitle }),
      mx.records.length === 0
        ? h('p', { class: 'empty-note', text: mx.nullMx ? t('Null MX: this domain declares that it does not accept email (RFC 7505).') : t('No record found.') })
        : h('div', { class: 'table-wrap', attrs: { tabindex: '0', role: 'region', 'aria-label': mxTitle } },
          h('table', { class: 'data-table card-table' },
            h('thead', {}, h('tr', {},
              h('th', { attrs: { scope: 'col' }, text: t('Priority') }),
              h('th', { attrs: { scope: 'col' }, text: t('Mail server') }),
              h('th', { attrs: { scope: 'col' }, text: t('TTL') }))),
            h('tbody', {}, mx.records.map((record) => h('tr', {},
              h('td', { class: 'mono num', attrs: { 'data-label': t('Priority') }, text: String(record.priority) }),
              h('td', { class: 'mono', attrs: { 'data-label': t('Mail server') }, text: record.host }),
              h('td', { class: 'mono', attrs: { 'data-label': t('TTL') }, text: `${record.ttl} s` }))))))),
    recordPanel(t('SPF: who may send as this domain'), spf?.text,
      spf && resultItem(t('Mail from other servers'), spf.all ?? '', {
        copy: false, mono: false,
        valueNode: h('span', {}, spf.all ? h('code', { text: `${spf.all}all` }) : null, ' ', allText(spf)),
      }),
      spf && resultItem(t('DNS lookups it needs'), `${spf.lookups} / 10`, { copy: false, note: t('Counted in this record only, not inside each include. SPF allows at most 10 in total (RFC 7208); above that, receivers treat it as an error.') }),
      spf && spf.includes.length > 0 && resultItem(t('Includes'), spf.includes.join(', '), { wide: true })),
    recordPanel(t('DMARC: what to do with mail that fails'), dmarc?.text,
      dmarc && resultItem(t('Policy'), dmarc.policy ?? '', {
        copy: false, mono: false,
        valueNode: h('span', {}, badge(dmarc.policy ?? t('missing'), POLICY_BADGE[dmarc.policy] ?? 'danger'), ' ', policyText(dmarc.policy)),
      }),
      dmarc && resultItem(t('Applies to'), `${dmarc.percent} %`, { copy: false, note: t('Share of failing mail the policy is applied to (pct).') }),
      dmarc && dmarc.reports && resultItem(t('Reports go to'), dmarc.reports, { wide: true })),
    report.selector
      ? recordPanel(t('DKIM: signature key for selector {selector}', { selector: report.selector }), dkim ? t('{type} public key, {length} characters in base64', { type: dkim.keyType.toUpperCase(), length: dkim.keyLength }) : null)
      : callout(t('DKIM was not checked: its record lives under a selector chosen by the mail provider. You can find it in the DKIM-Signature header of a message (s=…) and type it above.'), 'info'),
    h('p', { class: 'result-note', text: t('Answered by {provider} over HTTPS. DNS shows what the domain publishes, not whether a given message was signed: for that, use the header analyser.', { provider: provider?.name ?? provider }) }),
  );
}

function allText(spf) {
  if (spf.redirect) return t('Delegated to {domain} with redirect.', { domain: spf.redirect });
  if (spf.all === '-') return t('Rejected (hard fail).');
  if (spf.all === '~') return t('Accepted but marked as suspicious (soft fail).');
  if (spf.all === '?') return t('Neutral: no opinion.');
  if (spf.all === '+') return t('Allowed: anyone can send as this domain.');
  return t('No "all" term: other servers get a neutral result.');
}

function policyText(policy) {
  if (policy === 'reject') return t('Failing mail is rejected.');
  if (policy === 'quarantine') return t('Failing mail goes to spam.');
  if (policy === 'none') return t('Monitoring only: failing mail is still delivered.');
  return t('The record has no valid policy.');
}
