// Entry point: wires the views to the router, the theme toggle and the history panel.
// lang.js goes first: it picks the language before any view builds its texts.
import { initLanguageToggle } from './ui/lang.js';
import { t } from './lib/i18n.js';
import { addToHistory, clearHistory, loadHistory, onHistoryChange } from './ui/history.js';
import { readRoute, replaceRoute } from './ui/router.js';
import { initTheme } from './ui/theme.js';
import { h, render } from './ui/dom.js';
import { subnetView } from './views/subnet.js';
import { plannerView } from './views/planner.js';
import { rangesView } from './views/ranges.js';
import { compareView } from './views/compare.js';
import { convertView } from './views/convert.js';
import { ipv6View } from './views/ipv6.js';
import { dnsView } from './views/dns.js';
import { portsView } from './views/ports.js';
import { macView } from './views/mac.js';
import { maskView } from './views/mask.js';
import { subnets6View } from './views/subnets6.js';
import { mailView } from './views/mail.js';
import { headersView } from './views/headers.js';
import { passwordView } from './views/password.js';

const VIEWS = [subnetView, plannerView, rangesView, compareView, convertView, maskView, ipv6View, subnets6View, dnsView, portsView, mailView, headersView, macView, passwordView];
const byId = new Map(VIEWS.map((view) => [view.id, view]));
const DEFAULT_TOOL = 'subnet';
const APP_NAME = 'Network Toolkit';

let current = null;
// Set when the user picks a tool in the menu, so focus moves to the new heading
// (screen reader and keyboard users then start reading the tool, not the menu).
let focusHeading = false;

// Each view gets a small context object instead of touching the router or history directly.
function contextFor(view) {
  return {
    updateUrl: (params) => replaceRoute(view.id, params),
    remember: (label) => remember(view, label),
  };
}

// Results are remembered a moment after the last change, so typing "192.168.1.10/24"
// leaves one entry in Recent instead of one per keystroke. Leaving the tool saves at once.
const REMEMBER_DELAY = 900;
let pending = null;
let pendingTimer;

function flushRemember() {
  clearTimeout(pendingTimer);
  if (pending) addToHistory(pending);
  pending = null;
}

function remember(view, label) {
  clearTimeout(pendingTimer);
  if (pending && pending.tool !== view.id) addToHistory(pending);
  pending = { tool: view.id, toolTitle: view.title, label, hash: location.hash };
  pendingTimer = setTimeout(flushRemember, REMEMBER_DELAY);
}

// On a phone the menu is one scrolling row of tabs: mark which sides have more
// tabs out of view (the CSS draws a fade and an arrow there).
function updateNavHint() {
  const sidebar = document.getElementById('sidebar');
  const wrap = document.getElementById('sidebar-wrap');
  const max = sidebar.scrollWidth - sidebar.clientWidth;
  wrap.classList.toggle('more-left', sidebar.scrollLeft > 4);
  wrap.classList.toggle('more-right', max - sidebar.scrollLeft > 4);
}

function revealCurrentTab() {
  const sidebar = document.getElementById('sidebar');
  const link = sidebar.querySelector('a[aria-current="page"]');
  if (link && sidebar.scrollWidth > sidebar.clientWidth) {
    const target = link.offsetLeft - (sidebar.clientWidth - link.offsetWidth) / 2;
    sidebar.scrollTo({ left: Math.max(0, target) });
  }
  updateNavHint();
}

function showRoute() {
  const route = readRoute();
  const view = byId.get(route.tool);
  if (current && current !== view) flushRemember();
  if (!view) {
    // Unknown or empty hash: show the default tool without adding a history entry.
    replaceRoute(DEFAULT_TOOL, {});
    showRoute();
    return;
  }

  for (const section of document.querySelectorAll('.tool')) section.hidden = section.dataset.tool !== view.id;
  for (const link of document.querySelectorAll('.sidebar a[data-tool]')) {
    if (link.dataset.tool === view.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  document.title = `${t(view.title)} · ${APP_NAME}`;
  current = view;
  view.load(route.params);
  revealCurrentTab();

  if (focusHeading) {
    focusHeading = false;
    document.getElementById(`${view.id}-title`)?.focus();
  }
}

function renderHistory(items = loadHistory()) {
  const list = document.getElementById('recent-list');
  render(list, items.map((item) => h('li', {},
    h('a', { attrs: { href: item.hash } },
      h('span', { class: 'recent-tool', text: t(byId.get(item.tool)?.title ?? item.toolTitle) }),
      h('span', { class: 'recent-label mono', text: item.label })))));
  document.getElementById('recent-empty').hidden = items.length > 0;
  document.getElementById('recent-clear').hidden = items.length === 0;
}

// The "demo project" note stays until it is dismissed; the choice is remembered.
const NOTE_KEY = 'network-toolkit.note-dismissed';
function initDemoNote() {
  const note = document.getElementById('demo-note');
  let dismissed = false;
  try {
    dismissed = localStorage.getItem(NOTE_KEY) === '1';
  } catch {
    // Storage disabled: the note simply shows on every visit.
  }
  note.hidden = dismissed;
  document.getElementById('demo-note-close').addEventListener('click', () => {
    note.hidden = true;
    try {
      localStorage.setItem(NOTE_KEY, '1');
    } catch {
      // Cannot be remembered; it is hidden for this visit anyway.
    }
  });
}

function start() {
  initDemoNote();
  initTheme(document.getElementById('theme-toggle'));
  initLanguageToggle(document.getElementById('lang-toggle'));
  for (const view of VIEWS) view.init(contextFor(view));

  document.querySelector('.sidebar').addEventListener('click', (event) => {
    if (event.target.closest('a[data-tool]')) focusHeading = true;
  });
  // Clicking a history entry whose hash is already in the address bar fires no
  // "hashchange", so load it by hand in that case.
  document.getElementById('recent-list').addEventListener('click', (event) => {
    const link = event.target.closest('a');
    if (link && link.getAttribute('href') === location.hash) {
      event.preventDefault();
      showRoute();
    }
  });
  document.getElementById('recent-clear').addEventListener('click', () => clearHistory());
  onHistoryChange(renderHistory);
  window.addEventListener('hashchange', showRoute);
  window.addEventListener('pagehide', flushRemember);
  document.getElementById('sidebar').addEventListener('scroll', updateNavHint, { passive: true });
  window.addEventListener('resize', updateNavHint);

  renderHistory();
  showRoute();
}

start();
