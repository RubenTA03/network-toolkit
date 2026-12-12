// Interface language (English or Spanish).
// This module is the FIRST import of app.js on purpose: it picks the language and
// translates the static HTML before any view module runs, so every text a view
// builds afterwards already comes out in the right language.
//
// Order of preference: a saved choice, then the browser language, then English.
// Changing language saves the choice and reloads the page; the calculation survives
// because it lives in the URL hash.
import { getLanguage, hasTranslation, setLanguage, t } from '../lib/i18n.js';
import { ES } from '../i18n/es.js';

const KEY = 'network-toolkit.lang';
const DICTIONARIES = { en: {}, es: ES };
const TRANSLATED_ATTRIBUTES = ['placeholder', 'aria-label', 'title'];

function savedLanguage() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

function pickLanguage() {
  const saved = savedLanguage();
  if (saved in DICTIONARIES) return saved;
  return (navigator.language ?? 'en').toLowerCase().startsWith('es') ? 'es' : 'en';
}

/**
 * Translate the text already in the page: every text node and a few attributes.
 * The HTML needs no special markup; text without a dictionary entry (addresses,
 * code samples, brand names) is simply left as it is.
 */
function translateDocument() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.nodeValue.replace(/\s+/g, ' ').trim();
    if (text === '' || !hasTranslation(text)) continue;
    // Keep the spaces around inline elements such as <code>.
    const lead = /^\s/.test(node.nodeValue) ? ' ' : '';
    const trail = /\s$/.test(node.nodeValue) ? ' ' : '';
    node.nodeValue = `${lead}${t(text)}${trail}`;
  }
  for (const attribute of TRANSLATED_ATTRIBUTES) {
    for (const el of document.querySelectorAll(`[${attribute}]`)) {
      const value = el.getAttribute(attribute);
      if (hasTranslation(value)) el.setAttribute(attribute, t(value));
    }
  }
  const description = document.querySelector('meta[name="description"]');
  if (description && hasTranslation(description.content)) description.content = t(description.content);
}

/** The header button shows the language you would switch TO. */
export function initLanguageToggle(button) {
  const next = getLanguage() === 'es' ? 'en' : 'es';
  button.textContent = next.toUpperCase();
  const label = next === 'es' ? 'Cambiar a español' : 'Switch to English';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.setAttribute('lang', next);
  button.addEventListener('click', () => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Storage disabled: the choice cannot be kept, so the reload would undo it.
      return;
    }
    location.reload();
  });
}

const language = pickLanguage();
setLanguage(language, DICTIONARIES[language]);
document.documentElement.lang = language;
if (language !== 'en') translateDocument();
