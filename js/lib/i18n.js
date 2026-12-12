// Tiny translation helper. Pure: no DOM, so the libraries and the tests can use it.
//
// The English text IS the key: t('Copy {label}', { label }) looks the sentence up in
// the active dictionary and falls back to the English text itself. That keeps the code
// readable, needs no key names, and a missing translation shows English instead of
// breaking. A test (tests/i18n.test.js) checks that every text has a Spanish entry.

let language = 'en';
let dictionary = {};

/** Switch language. `dict` maps English text -> translated text ({} for English). */
export function setLanguage(lang, dict = {}) {
  language = lang;
  dictionary = dict;
}

export function getLanguage() {
  return language;
}

/** True when the active dictionary has an entry for this English text. */
export function hasTranslation(text) {
  return Object.hasOwn(dictionary, text);
}

/** Translate `text` and fill {placeholders} from `params`. */
export function t(text, params) {
  const template = Object.hasOwn(dictionary, text) ? dictionary[text] : text;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) => (Object.hasOwn(params, key) ? String(params[key]) : match));
}

/** Pick the singular or plural sentence by `n` and translate it; {n} is filled in. */
export function plural(n, one, many, params = {}) {
  return t(n === 1 ? one : many, { n, ...params });
}

/**
 * Marks a text that is translated later with t(variable), e.g. names kept in data
 * tables. Returns the text unchanged; it only exists so the i18n test can find it.
 */
export const mark = (text) => text;
