// Email header analyser: reads the raw headers of a message ("Show original" in
// Gmail, "View source" in Outlook) and explains the route it took and whether the
// sender checks (SPF, DKIM, DMARC) passed. Pure text parsing: nothing is sent anywhere.
import { InputError } from './ipv4.js';
import { t } from './i18n.js';

export const MAX_INPUT = 200_000; // characters; real headers are a few KB

/**
 * Split raw text into header fields.
 * A header can continue on the next lines if they start with a space or a tab
 * ("folding", RFC 5322), and the headers end at the first empty line.
 */
export function parseHeaders(raw) {
  const text = String(raw ?? '').replace(/\r\n?/g, '\n').replace(/^\s*\n/, '');
  if (text.trim() === '') throw new InputError(t('Paste the headers of a message.'));
  if (text.length > MAX_INPUT) throw new InputError(t('That is too much text. Paste only the headers, not the whole message.'));

  const headers = [];
  for (const line of text.split('\n')) {
    if (line.trim() === '') break; // end of the headers, the body starts
    if (/^[ \t]/.test(line)) {
      if (headers.length > 0) headers.at(-1).value += ` ${line.trim()}`;
      continue;
    }
    const match = /^([!-9;-~]+)\s*:\s?(.*)$/.exec(line);
    if (match) headers.push({ name: match[1], value: match[2].trim() });
  }
  if (headers.length === 0) throw new InputError(t('No headers found. Each one looks like "Name: value", for example "Received: from …".'));
  return headers;
}

/** All the values of a header, top to bottom. Header names ignore case. */
export function headerValues(headers, name) {
  const wanted = name.toLowerCase();
  return headers.filter((header) => header.name.toLowerCase() === wanted).map((header) => header.value);
}

/**
 * Decode "encoded words" (RFC 2047), the way headers carry accents and emoji:
 * "=?UTF-8?B?SG9sYSBSdWLDqW4=?=" or "=?iso-8859-1?Q?Jos=E9?=".
 */
export function decodeEncodedWords(value) {
  return String(value)
    // Whitespace between two encoded words is not part of the text.
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .replace(/=\?([^?\s]+)\?([bBqQ])\?([^?\s]*)\?=/g, (whole, charset, encoding, data) => {
      try {
        let bytes;
        if (encoding.toLowerCase() === 'b') {
          bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        } else {
          const plain = data.replace(/_/g, ' ').replace(/=([0-9a-fA-F]{2})/g, (m, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
          bytes = Uint8Array.from(plain, (c) => c.charCodeAt(0));
        }
        return new TextDecoder(charset).decode(bytes);
      } catch {
        return whole; // unknown charset or broken data: show it as it came
      }
    });
}

/** Pull the address and its domain out of "Name <user@example.com>". */
export function extractAddress(value) {
  const text = String(value ?? '');
  const match = /<([^<>\s]*@[^<>\s]+)>/.exec(text) ?? /([^\s<>"(),;:]+@[^\s<>"(),;:]+)/.exec(text);
  if (!match) return null;
  const address = match[1].toLowerCase();
  return { address, domain: address.slice(address.lastIndexOf('@') + 1).replace(/\.$/, '') };
}

/** True when both domains are the same or one is a subdomain of the other. */
export function relatedDomains(a, b) {
  if (!a || !b) return false;
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

function parseDate(text) {
  // Dates may end with a comment such as "(CET)", which Date.parse does not always accept.
  const time = Date.parse(String(text ?? '').replace(/\([^)]*\)/g, '').trim());
  return Number.isNaN(time) ? null : time;
}

/**
 * One "Received" header: "from A (… [IP]) by B with PROTOCOL id …; DATE".
 * Every server that handles the message adds one at the top.
 */
export function parseReceived(value) {
  const cut = value.lastIndexOf(';');
  const body = cut === -1 ? value : value.slice(0, cut);
  const dateText = cut === -1 ? '' : value.slice(cut + 1).trim();
  const word = (keyword) => new RegExp(`(?:^|\\s)${keyword}\\s+([^\\s;()]+)`, 'i').exec(body)?.[1] ?? null;
  const ip = /\[(?:IPv6:)?([0-9a-fA-F:.]{3,})\]/.exec(body)?.[1] ?? null;
  return { from: word('from'), by: word('by'), protocol: word('with'), ip, dateText, time: parseDate(dateText) };
}

/** Hops in the order the message travelled (the headers list them newest first). */
export function parseRoute(headers) {
  const hops = headerValues(headers, 'Received').map(parseReceived).reverse();
  let previous = null;
  for (const hop of hops) {
    // Seconds spent since the previous hop. Server clocks differ a little, so small
    // negative values are normal; they are kept so the view can show them as they are.
    hop.delay = hop.time !== null && previous !== null ? Math.round((hop.time - previous) / 1000) : null;
    if (hop.time !== null) previous = hop.time;
  }
  const times = hops.map((hop) => hop.time).filter((time) => time !== null);
  const total = times.length >= 2 ? Math.round((times.at(-1) - times[0]) / 1000) : null;
  return { hops, totalSeconds: total };
}

/**
 * Results of the sender checks. They come from "Authentication-Results", written by
 * the server that received the message. Only the top one is trusted: the ones below
 * could have been added by the sender to look legitimate.
 */
export function parseAuthentication(headers) {
  const results = headerValues(headers, 'Authentication-Results');
  const top = results[0] ?? null;
  const read = (method) => {
    if (top === null) return null;
    const match = new RegExp(`(?:^|[;\\s])${method}=([a-z]+)([^;]*)`, 'i').exec(top);
    if (!match) return null;
    const detail = (key) => new RegExp(`${key}=([^\\s;]+)`, 'i').exec(match[2])?.[1] ?? null;
    return {
      result: match[1].toLowerCase(),
      domain: detail('header\\.d') ?? detail('header\\.from') ?? detail('smtp\\.mailfrom') ?? detail('header\\.i'),
    };
  };
  let spf = read('spf');
  if (spf === null) {
    // Older servers write the SPF result in its own header.
    const received = headerValues(headers, 'Received-SPF')[0];
    const match = received && /^([a-z]+)/i.exec(received);
    if (match) spf = { result: match[1].toLowerCase(), domain: null };
  }
  return {
    server: top === null ? null : top.split(';')[0].trim() || null,
    spf,
    dkim: read('dkim'),
    dmarc: read('dmarc'),
    hasResults: top !== null,
    extraResults: Math.max(results.length - 1, 0),
  };
}

/** 95 -> "1 min 35 s"; 4000 -> "1 h 6 min". */
export function formatDelay(seconds) {
  if (seconds === null || seconds === undefined) return '';
  const sign = seconds < 0 ? '-' : '';
  let rest = Math.abs(seconds);
  if (rest < 60) return `${sign}${rest} s`;
  const parts = [];
  for (const [label, size] of [['d', 86400], ['h', 3600], ['min', 60]]) {
    if (rest >= size) {
      parts.push(`${Math.floor(rest / size)} ${label}`);
      rest %= size;
    }
  }
  if (rest > 0 && parts.length < 2) parts.push(`${rest} s`);
  return sign + parts.slice(0, 2).join(' ');
}

const FAILED = new Set(['fail', 'softfail', 'permerror', 'temperror']);

/** Things worth a look, each with a level: 'ok', 'info' or 'warning'. */
function findings({ from, returnPath, replyTo, auth, route }) {
  const list = [];
  const add = (level, text) => list.push({ level, text });

  for (const [name, check] of [['SPF', auth.spf], ['DKIM', auth.dkim], ['DMARC', auth.dmarc]]) {
    if (check === null) continue;
    if (check.result === 'pass') add('ok', t('{check} passed.', { check: name }));
    else if (FAILED.has(check.result)) add('warning', t('{check} did not pass ({result}).', { check: name, result: check.result }));
    else add('info', t('{check} result: {result}.', { check: name, result: check.result }));
  }
  if (!auth.hasResults && auth.spf === null) {
    add('info', t('There is no Authentication-Results header, so these headers do not say whether SPF, DKIM or DMARC passed.'));
  }
  if (auth.extraResults > 0) {
    add('info', t('There are several Authentication-Results headers. Only the top one is shown: the server that received the message writes it, and the ones below could be forged.'));
  }
  if (from && replyTo && !relatedDomains(from.domain, replyTo.domain)) {
    add('warning', t('Replies go to another domain ({reply}) than the sender shown ({from}). Phishing messages often do this.', { reply: replyTo.domain, from: from.domain }));
  }
  if (from && returnPath && !relatedDomains(from.domain, returnPath.domain)) {
    add('info', t('The bounce address (Return-Path) belongs to {bounce}, not to {from}. This is normal when a mailing service sends the message, but check it if you did not expect it.', { bounce: returnPath.domain, from: from.domain }));
  }
  if (route.totalSeconds !== null && route.totalSeconds > 600) {
    add('info', t('The message took {time} from the first server to the last one.', { time: formatDelay(route.totalSeconds) }));
  }
  if (route.hops.length === 0) {
    add('info', t('There are no Received headers, so the route cannot be shown.'));
  }
  return list;
}

/** Full analysis of the pasted headers. */
export function analyzeHeaders(raw) {
  const headers = parseHeaders(raw);
  const first = (name) => {
    const value = headerValues(headers, name)[0];
    return value === undefined ? null : decodeEncodedWords(value);
  };
  const summary = {
    from: first('From'),
    to: first('To'),
    subject: first('Subject'),
    date: first('Date'),
    messageId: first('Message-ID'),
    returnPath: first('Return-Path'),
    replyTo: first('Reply-To'),
  };
  const route = parseRoute(headers);
  const auth = parseAuthentication(headers);
  const from = extractAddress(summary.from);
  const returnPath = extractAddress(summary.returnPath);
  const replyTo = extractAddress(summary.replyTo);
  return {
    headerCount: headers.length,
    summary,
    from,
    route,
    auth,
    // The first hop that shows an IP address is the closest thing to the sender's server.
    originIp: route.hops.find((hop) => hop.ip !== null)?.ip ?? null,
    findings: findings({ from, returnPath, replyTo, auth, route }),
  };
}
