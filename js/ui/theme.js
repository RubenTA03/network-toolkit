// Light/dark theme. Without a saved choice the page follows the operating system
// (prefers-color-scheme). Pressing the button saves an explicit choice.
// A tiny inline script in index.html applies the saved theme before the CSS paints,
// to avoid a white flash when the user picked dark.
import { icon } from './dom.js';
import { t } from '../lib/i18n.js';

const KEY = 'network-toolkit.theme';
const systemDark = window.matchMedia('(prefers-color-scheme: dark)');

function savedTheme() {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function currentTheme() {
  return document.documentElement.dataset.theme ?? (systemDark.matches ? 'dark' : 'light');
}

function apply(theme, button) {
  document.documentElement.dataset.theme = theme;
  const next = theme === 'dark' ? 'light' : 'dark';
  button.replaceChildren(icon(theme === 'dark' ? 'sun' : 'moon'));
  const label = next === 'dark' ? t('Switch to dark theme') : t('Switch to light theme');
  button.setAttribute('aria-label', label);
  button.title = label;
}

export function initTheme(button) {
  apply(savedTheme() ?? currentTheme(), button);

  button.addEventListener('click', () => {
    const theme = currentTheme() === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem(KEY, theme);
    } catch {
      // Not saved, but the switch still works for this visit.
    }
    apply(theme, button);
  });

  // Follow live OS changes only while the user has not chosen a theme.
  systemDark.addEventListener('change', (event) => {
    if (!savedTheme()) apply(event.matches ? 'dark' : 'light', button);
  });
}
