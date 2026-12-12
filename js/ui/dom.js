import { getLanguage, t } from '../lib/i18n.js';
// Small DOM helpers shared by every view.
// Results are built with createElement + textContent, never by pasting strings into
// innerHTML: DNS answers come from the Internet, and textContent makes sure a TXT record
// like "<img onerror=...>" is shown as text instead of being run as HTML.

/**
 * Create an element. `props` may contain: id, class, text, attrs (object), on (events), dataset.
 * Children can be nodes or strings; null/false/undefined are skipped so callers can
 * write `condition && h(...)`.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  if (props.id) el.id = props.id;
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  for (const [name, value] of Object.entries(props.attrs ?? {})) {
    if (value === false || value === null || value === undefined) continue;
    el.setAttribute(name, value === true ? '' : String(value));
  }
  for (const [event, handler] of Object.entries(props.on ?? {})) el.addEventListener(event, handler);
  Object.assign(el.dataset, props.dataset ?? {});
  append(el, children);
  return el;
}

function append(parent, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

/** Replace all children of an element. */
export function render(parent, ...children) {
  parent.replaceChildren();
  append(parent, children);
}

// Inline SVG icons (static strings written here, so innerHTML is safe for them).
const ICONS = {
  copy: '<path d="M8 8h11v11H8z"/><path d="M5 15H4V4h11v1"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  download: '<path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M5 19h14"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  arrowLeft: '<path d="M15 5l-7 7 7 7"/>',
  arrowRight: '<path d="M9 5l7 7-7 7"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v4m0 3v.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-9.5V8"/>',
};

export function icon(name) {
  const span = document.createElement('span');
  span.className = 'icon';
  span.setAttribute('aria-hidden', 'true');
  span.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ''}</svg>`;
  return span;
}

/** Copy text, with a fallback for browsers or contexts without the async Clipboard API. */
export async function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return;
    } catch {
      // Permission denied (some embedded browsers, or the page lost focus): try the old way.
    }
  }
  const area = h('textarea', { attrs: { readonly: true, 'aria-hidden': 'true' }, class: 'offscreen' });
  area.value = text;
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('Copy failed');
}

/** Icon button that copies `text` (a string or a function returning one). */
export function copyButton(text, label) {
  const button = h('button', {
    class: 'icon-button copy-button',
    attrs: { type: 'button', 'aria-label': t('Copy {label}', { label }), title: t('Copy {label}', { label }) },
  }, icon('copy'));
  button.addEventListener('click', async () => {
    const value = typeof text === 'function' ? text() : text;
    try {
      await copyText(value);
      button.replaceChildren(icon('check'));
      button.classList.add('copied');
      announce(t('Copied {label}', { label }));
      setTimeout(() => {
        button.replaceChildren(icon('copy'));
        button.classList.remove('copied');
      }, 1500);
    } catch {
      announce(t('Could not copy. Select the text and press Ctrl+C.'));
    }
  });
  return button;
}

/** Text button with an icon, e.g. "Export CSV". */
export function actionButton(label, iconName, onClick, extraClass = '') {
  return h('button', { class: `button secondary ${extraClass}`.trim(), attrs: { type: 'button' }, on: { click: onClick } },
    iconName && icon(iconName), label);
}

/**
 * One label/value pair of a results grid (inside a <dl>).
 * options: copy (default true), mono (default true), note (small text below), wide.
 */
export function resultItem(label, value, { copy = true, mono = true, note = null, wide = false, valueNode = null } = {}) {
  return h('div', { class: `result-item${wide ? ' wide' : ''}` },
    h('dt', { text: label }),
    h('dd', {},
      h('span', { class: mono ? 'value mono' : 'value' }, valueNode ?? String(value)),
      copy && copyButton(String(value), label.toLowerCase()),
    ),
    note && h('p', { class: 'result-note', text: note }),
  );
}

export function badge(text, variant = 'neutral') {
  return h('span', { class: `badge badge-${variant}`, text });
}

/** Callout box for warnings and tips. */
export function callout(text, variant = 'info') {
  return h('div', { class: `callout callout-${variant}`, attrs: { role: variant === 'error' ? 'alert' : null } },
    icon(variant === 'info' ? 'info' : 'alert'),
    h('p', {}, text),
  );
}

/** Show or clear the inline error below an input (needs an element with id `<input id>-error`). */
export function setFieldError(input, message) {
  const errorEl = document.getElementById(`${input.id}-error`);
  if (message) {
    input.setAttribute('aria-invalid', 'true');
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.hidden = false;
    }
  } else {
    input.removeAttribute('aria-invalid');
    if (errorEl) {
      errorEl.textContent = '';
      errorEl.hidden = true;
    }
  }
}

let toastTimer;
/** Short message in the global live region (and a visible toast). */
export function announce(message) {
  const toast = document.getElementById('toast');
  if (!toast) return;
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2200);
}

export function debounce(fn, ms = 150) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

/** Save text as a file without a server: build a Blob and click a temporary link. */
export function downloadText(filename, text, mime = 'text/plain') {
  const url = URL.createObjectURL(new Blob([text], { type: `${mime};charset=utf-8` }));
  const link = h('a', { attrs: { href: url, download: filename } });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const formatNumber = (n) => Number(n).toLocaleString(getLanguage() === 'es' ? 'es-ES' : 'en-US', { useGrouping: 'always' });

/** Example buttons under an input: clicking one fills the input and runs the tool. */
export function exampleButtons(container, examples, onPick) {
  render(container,
    h('span', { class: 'examples-label', text: t('Try:') }),
    examples.map((example) =>
      h('button', { class: 'chip', attrs: { type: 'button' }, text: example.label ?? example, on: { click: () => onPick(example) } })),
  );
}

/**
 * Show a validation error at the right moment. While the user is still typing ('live')
 * a half-written address is not an error yet, so stay quiet unless an error is already
 * visible (then keep it up to date). On submit, blur or page load, always show it.
 * Errors that are not InputError are real bugs and are re-thrown.
 */
export function reportInputError(input, error, mode) {
  if (error?.name !== 'InputError') throw error;
  if (mode !== 'live' || input.getAttribute('aria-invalid') === 'true') {
    setFieldError(input, error.message);
    return true;
  }
  return false;
}

/** Standard wiring: live update while typing, 'commit' on blur/change and on submit. */
export function wireForm(form, inputs, run) {
  const live = debounce(() => run('live'), 200);
  for (const input of inputs) {
    input.addEventListener('input', live);
    input.addEventListener('change', () => run('commit'));
  }
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    run('commit');
  });
}