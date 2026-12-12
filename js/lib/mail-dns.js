// Mail DNS check: reads the records that decide where a domain's mail goes (MX) and
// who may send in its name (SPF, DMARC, optionally DKIM), and points out common
// mistakes. The parsing here is pure; the view does the DNS queries with dns.js.
import { InputError } from './ipv4.js';
import { normalizeDomain } from './dns.js';
import { t } from './i18n.js';

/** Accepts "example.com", "user@example.com" or a URL, and returns the domain. */
export function mailDomain(text) {
  const value = String(text ?? '').trim();
  if (value === '') throw new InputError(t('Enter a domain or an email address, for example example.com.'));
  const at = value.lastIndexOf('@');
  return normalizeDomain(at === -1 ? value : value.slice(at + 1));
}

/** DKIM selectors are DNS labels: "selector1", "google", "s1". */
export function parseSelector(text) {
  const value = String(text ?? '').trim().toLowerCase();
  if (value === '') return null;
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(value) || value.length > 63) {
    throw new InputError(t('"{selector}" is not a valid DKIM selector: use letters, digits and hyphens.', { selector: text }));
  }
  return value;
}

/** MX answers ("10 mail.example.com.") sorted by priority, lowest first. */
export function parseMx(answers) {
  const records = answers
    .filter((record) => record.type === 'MX')
    .map((record) => ({
      priority: Number(record.fields?.priority),
      host: String(record.fields?.exchange ?? '').replace(/\.$/, ''),
      ttl: record.ttl,
    }))
    .sort((a, b) => a.priority - b.priority || a.host.localeCompare(b.host));
  // "0 ." is the null MX (RFC 7505): the domain says it accepts no mail at all.
  const nullMx = records.length === 1 && records[0].host === '';
  return { records: nullMx ? [] : records, nullMx };
}

// Mechanisms that make the receiving server do another DNS query. SPF allows 10 at most.
const LOOKUP_TERMS = new Set(['include', 'a', 'mx', 'ptr', 'exists', 'redirect']);

/** Break an SPF record ("v=spf1 include:_spf.example.com ~all") into its terms. */
export function parseSpf(text) {
  const parts = String(text ?? '').trim().split(/\s+/);
  if (parts[0]?.toLowerCase() !== 'v=spf1') return null;
  const terms = parts.slice(1).map((part) => {
    const match = /^([+\-~?]?)([a-z0-9]+)(?:[:=](.*)|(\/.*))?$/i.exec(part);
    if (!match) return { qualifier: '+', type: part.toLowerCase(), value: null, raw: part };
    return { qualifier: match[1] || '+', type: match[2].toLowerCase(), value: match[3] ?? match[4] ?? null, raw: part };
  });
  const all = terms.find((term) => term.type === 'all') ?? null;
  return {
    text: text.trim(),
    terms,
    all: all === null ? null : all.qualifier,
    redirect: terms.find((term) => term.type === 'redirect')?.value ?? null,
    includes: terms.filter((term) => term.type === 'include').map((term) => term.value),
    lookups: terms.filter((term) => LOOKUP_TERMS.has(term.type)).length,
  };
}

/** Break a DMARC record ("v=DMARC1; p=quarantine; rua=mailto:…") into its tags. */
export function parseDmarc(text) {
  const value = String(text ?? '').trim();
  if (!/^v\s*=\s*DMARC1\s*(;|$)/i.test(value)) return null;
  const tags = {};
  for (const part of value.split(';')) {
    const cut = part.indexOf('=');
    if (cut === -1) continue;
    tags[part.slice(0, cut).trim().toLowerCase()] = part.slice(cut + 1).trim();
  }
  return {
    text: value,
    tags,
    policy: tags.p?.toLowerCase() ?? null,
    subdomainPolicy: tags.sp?.toLowerCase() ?? null,
    percent: tags.pct === undefined ? 100 : Number(tags.pct),
    reports: tags.rua ?? null,
  };
}

/** Break a DKIM key record ("v=DKIM1; k=rsa; p=MIIB…") into what matters. */
export function parseDkim(text) {
  const value = String(text ?? '').trim();
  if (!/(^|;)\s*p\s*=/.test(value)) return null;
  const tags = {};
  for (const part of value.split(';')) {
    const cut = part.indexOf('=');
    if (cut === -1) continue;
    tags[part.slice(0, cut).trim().toLowerCase()] = part.slice(cut + 1).trim().replace(/\s+/g, '');
  }
  return { keyType: tags.k ?? 'rsa', revoked: tags.p === '', keyLength: tags.p.length };
}

/**
 * Put the answers together. Each argument is the list of TXT strings (or MX answers)
 * the view got from DNS; `dkim` is null when no selector was asked for.
 * Returns the parsed records and a list of findings: { level, text }.
 */
export function assessMail({ domain, mxAnswers, txt, dmarcTxt, dkimTxt = null, selector = null }) {
  const list = [];
  const add = (level, text) => list.push({ level, text });

  const mx = parseMx(mxAnswers);
  if (mx.nullMx) add('info', t('{domain} publishes a null MX: it declares that it does not accept mail.', { domain }));
  else if (mx.records.length === 0) add('warning', t('No MX records: mail to {domain} has no server to go to (some senders fall back to the A record, but do not rely on it).', { domain }));
  else if (mx.records.length === 1) add('info', t('Only one mail server. It works, but there is no backup if it goes down.'));
  else add('ok', t('{n} mail servers, tried in order of priority.', { n: mx.records.length }));

  const spfRecords = txt.filter((value) => /^v=spf1(\s|$)/i.test(value.trim()));
  const spf = spfRecords.length > 0 ? parseSpf(spfRecords[0]) : null;
  if (spfRecords.length === 0) {
    add('warning', t('No SPF record: receiving servers cannot tell which servers may send mail for {domain}.', { domain }));
  } else {
    if (spfRecords.length > 1) add('warning', t('There are {n} SPF records. Only one is allowed: with several, SPF fails (permerror).', { n: spfRecords.length }));
    if (spf.all === '+') add('warning', t('SPF ends in "+all", which allows ANY server to send for the domain. It protects nothing.'));
    else if (spf.all === '-') add('ok', t('SPF ends in "-all": mail from servers not listed is rejected.'));
    else if (spf.all === '~') add('ok', t('SPF ends in "~all" (soft fail): mail from servers not listed is accepted but marked as suspicious.'));
    else if (spf.all === '?') add('info', t('SPF ends in "?all" (neutral): it lists servers but does not ask to reject the rest.'));
    else if (spf.redirect === null) add('info', t('SPF has no "all" term at the end, so servers not listed get a neutral result.'));
    if (spf.lookups > 10) add('warning', t('SPF needs {n} DNS lookups in this record alone; the limit is 10 and beyond it SPF fails.', { n: spf.lookups }));
    if (spf.terms.some((term) => term.type === 'ptr')) add('info', t('SPF uses the "ptr" mechanism, which is slow and discouraged (RFC 7208).'));
  }

  const dmarcRecords = dmarcTxt.filter((value) => /^v\s*=\s*DMARC1/i.test(value.trim()));
  const dmarc = dmarcRecords.length > 0 ? parseDmarc(dmarcRecords[0]) : null;
  if (dmarc === null) {
    add('warning', t('No DMARC record at _dmarc.{domain}: nobody is told what to do with mail that fails SPF and DKIM.', { domain }));
  } else {
    if (dmarcRecords.length > 1) add('warning', t('There are {n} DMARC records. Only one is allowed.', { n: dmarcRecords.length }));
    if (dmarc.policy === 'none') add('info', t('DMARC policy is "none": it only monitors. Mail that fails the checks is still delivered.'));
    else if (dmarc.policy === 'quarantine') add('ok', t('DMARC policy is "quarantine": mail that fails the checks goes to spam.'));
    else if (dmarc.policy === 'reject') add('ok', t('DMARC policy is "reject": mail that fails the checks is refused.'));
    else add('warning', t('The DMARC record has no valid policy (p=none, quarantine or reject).'));
    if (dmarc.policy !== null && dmarc.percent < 100) add('info', t('The DMARC policy applies to {n}% of the messages only (pct).', { n: dmarc.percent }));
    if (dmarc.reports === null) add('info', t('DMARC has no report address (rua), so the domain owner gets no reports about failures.'));
  }

  let dkim = null;
  if (selector !== null) {
    const keys = (dkimTxt ?? []).map(parseDkim).filter(Boolean);
    dkim = keys[0] ?? null;
    if (dkim === null) add('warning', t('No DKIM key found for the selector "{selector}". Check the selector name: it appears as s= in the DKIM-Signature header of a message.', { selector }));
    else if (dkim.revoked) add('warning', t('The DKIM key of the selector "{selector}" is revoked (empty p=).', { selector }));
    else add('ok', t('DKIM key published for the selector "{selector}".', { selector }));
  }

  return { domain, mx, spf, spfCount: spfRecords.length, dmarc, dkim, selector, findings: list };
}
