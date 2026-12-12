import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { hasTranslation, mark, plural, setLanguage, t } from '../js/lib/i18n.js';
import { ES } from '../js/i18n/es.js';
import { CATEGORIES, PORTS } from '../js/lib/ports-data.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

// Texts that are spelled the same in English and Spanish (words that coincide, protocol and
// product names, sample values), so their Spanish entry equals the key on purpose.
const SAME_IN_BOTH = new Set([
  'TTL', 'DKIM', 'CIDR', 'Reply-To', 'Message-ID', 'Host A', 'Host B', '50 hosts', // names and samples
  'Broadcast', 'Multicast', 'Multicast (RFC 5771)', 'Loopback (RFC 1122)', 'Unicast (individual)', // same word
  'Hexadecimal', 'Web', 'global', 'local', 'individual', 'universal', // same word
  'Teredo', '6to4', 'Campus /22 (VLSM)', 'NXDOMAIN: {meaning}', // technology and sample names
  'Windows Remote Management / PowerShell Remoting.', // product names only
]);

// Static texts of index.html that are data, not words, and so have no Spanish entry:
// own and protocol names, and the sample domain and DKIM selector used as placeholders.
// (Numbers, addresses, MACs and other texts without words are recognised by the rule below.)
const STATIC_DATA = new Set(['Network Toolkit', 'IPv4', 'IPv6', 'TCP', 'UDP', 'example.com', 'selector1']);

function jsFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      if (relative(ROOT, path).split(sep).join('/') === 'js/i18n') continue;
      out.push(...jsFiles(path));
    } else if (name.endsWith('.js')) out.push(path);
  }
  return out;
}

/** Parse a string literal starting at src[i]; null if it is not a plain literal. */
function literalAt(src, i) {
  const quote = src[i];
  if (quote !== "'" && quote !== '"' && quote !== '`') return null;
  let value = '';
  let j = i + 1;
  while (j < src.length && src[j] !== quote) {
    if (src[j] === '\\') {
      const next = src[j + 1];
      value += next === 'n' ? '\n' : next;
      j += 2;
      continue;
    }
    if (quote === '`' && src[j] === '$' && src[j + 1] === '{') return null;
    value += src[j++];
  }
  return { value, end: j + 1 };
}

function skipSpace(src, i) {
  while (/\s/.test(src[i])) i++;
  return i;
}

/** First string-literal argument of every t(), mark() and plural() call (both forms of plural). */
function extractKeys(src) {
  const keys = [];
  const call = /(?<![\w.$])(t|mark|plural)\(/g;
  let match;
  while ((match = call.exec(src))) {
    let i = match.index + match[0].length;
    if (match[1] === 'plural') {
      const comma = src.indexOf(',', i);
      if (comma === -1) continue;
      i = skipSpace(src, comma + 1);
    }
    const first = literalAt(src, i);
    if (!first) continue; // t(variable): translated through mark() elsewhere
    keys.push(first.value);
    if (match[1] === 'plural') {
      const comma = src.indexOf(',', first.end);
      const second = comma === -1 ? null : literalAt(src, skipSpace(src, comma + 1));
      if (second) keys.push(second.value);
    }
  }
  return keys;
}

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');

function decodeEntities(text) {
  return text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// ---------------------------------------------------------------------------------------
// (a) the helper itself

test('t, plural and mark: English passthrough, placeholders, plural and fallback', () => {
  try {
    setLanguage('en', {});
    assert.equal(t('Hello {name}', { name: 'Ana' }), 'Hello Ana');
    assert.equal(t('No params {x}'), 'No params {x}');
    assert.equal(t('Keep {missing}', { other: 1 }), 'Keep {missing}');
    assert.equal(plural(1, '{n} item', '{n} items'), '1 item');
    assert.equal(plural(3, '{n} item', '{n} items'), '3 items');
    assert.equal(plural(0, '{n} item', '{n} items'), '0 items');
    assert.equal(plural(2, '{n} of {total}', '{n} of {total}', { total: 9 }), '2 of 9');
    assert.equal(mark('Weak'), 'Weak');
    assert.equal(hasTranslation('Hello {name}'), false);

    setLanguage('es', { 'Hello {name}': 'Hola {name}', '{n} item': '{n} cosa', '{n} items': '{n} cosas' });
    assert.equal(t('Hello {name}', { name: 'Ana' }), 'Hola Ana');
    assert.equal(plural(1, '{n} item', '{n} items'), '1 cosa');
    assert.equal(plural(5, '{n} item', '{n} items'), '5 cosas');
    assert.equal(hasTranslation('Hello {name}'), true);
    // A missing key falls back to the English text, placeholders still filled.
    assert.equal(t('Not in the dictionary {x}', { x: 7 }), 'Not in the dictionary 7');
    assert.equal(hasTranslation('Not in the dictionary {x}'), false);
    // Keys such as "constructor" must not be read from Object.prototype.
    assert.equal(hasTranslation('constructor'), false);
    assert.equal(t('toString'), 'toString');
  } finally {
    setLanguage('en', {});
  }
});

// ---------------------------------------------------------------------------------------
// (b) every t() / plural() / mark() literal in the sources has a Spanish entry

test('every t(), plural() and mark() text in js/ is in the Spanish dictionary with the same placeholders', () => {
  const problems = [];
  let count = 0;
  for (const file of jsFiles(join(ROOT, 'js'))) {
    const rel = relative(ROOT, file).split(sep).join('/');
    for (const key of extractKeys(readFileSync(file, 'utf8'))) {
      count++;
      if (!Object.hasOwn(ES, key)) {
        problems.push(`${rel}: missing "${key}"`);
      } else if (placeholders(ES[key]) !== placeholders(key)) {
        problems.push(`${rel}: placeholders differ in "${key}"`);
      }
    }
  }
  assert.ok(count > 300, `only ${count} texts found: the scan is probably broken`);
  assert.deepEqual(problems, []);
});

// ---------------------------------------------------------------------------------------
// (c) static texts of index.html (what js/ui/lang.js looks up)

function staticTexts() {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '');
  const found = new Set();
  const add = (text) => {
    const clean = decodeEntities(text).replace(/\s+/g, ' ').trim();
    if (clean) found.add(clean);
  };
  // lang.js walks every text node of <body>, <code> included; <script> and <style> have no
  // translatable text in the page, so they are dropped here.
  const withoutCode = body.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
  for (const m of withoutCode.matchAll(/>([^<]+)</g)) add(m[1]);
  for (const attribute of ['placeholder', 'aria-label', 'title']) {
    for (const m of withoutCode.matchAll(new RegExp(`\\s${attribute}="([^"]*)"`, 'g'))) {
      // Attribute values are looked up as they are, without collapsing spaces.
      found.add(decodeEntities(m[1]));
    }
  }
  const description = html.match(/<meta name="description" content="([^"]*)"/);
  if (description) found.add(decodeEntities(description[1]));
  return [...found];
}

test('every static text of index.html is translated or clearly data', () => {
  const texts = staticTexts();
  assert.ok(texts.length > 100, 'the HTML scan found too few texts');
  const data = (text) =>
    !/\p{L}/u.test(text) || // numbers and symbols only
    STATIC_DATA.has(text) ||
    // Sample addresses: 192.168.1.10, 0xC0A8010A, 00:1A:2B:3C:4D:5E, 2001:db8::1/64, ranges.
    (/\d/.test(text) && /^[0-9a-fA-Fx:./,\s…-]+$/.test(text));
  const missing = texts.filter((text) => !Object.hasOwn(ES, text) && !data(text));
  assert.deepEqual(missing, []);
});

// ---------------------------------------------------------------------------------------
// (d) data tables of the ports reference

test('every port category, description and security note is translated', () => {
  const missing = [];
  for (const category of CATEGORIES) if (!Object.hasOwn(ES, category)) missing.push(category);
  for (const port of PORTS) {
    if (!Object.hasOwn(ES, port.category)) missing.push(port.category);
    if (!Object.hasOwn(ES, port.description)) missing.push(port.description);
    if (port.security && !Object.hasOwn(ES, port.security)) missing.push(port.security);
  }
  assert.deepEqual([...new Set(missing)], []);
});

// ---------------------------------------------------------------------------------------
// (e) sanity of the dictionary

test('no Spanish value is empty or left equal to its English key', () => {
  const empty = [];
  const same = [];
  for (const [key, value] of Object.entries(ES)) {
    if (typeof value !== 'string' || value.trim() === '') empty.push(key);
    else if (value === key && !SAME_IN_BOTH.has(key) && /\p{L}/u.test(key)) same.push(key);
  }
  assert.deepEqual(empty, []);
  assert.deepEqual(same, []);
});
