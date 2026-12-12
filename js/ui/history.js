// Recent calculations, kept in localStorage so they survive a page reload.
// localStorage can throw (private mode, storage disabled, quota), so every access
// is wrapped: the app must keep working without history.

const KEY = 'network-toolkit.history.v1';
const MAX_ITEMS = 12;
const listeners = new Set();

export function loadHistory() {
  try {
    const items = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    // Only in-app links (#/...) are kept: the hash ends up in an <a href>, and a value
    // edited by hand in storage must not become a javascript: or external link.
    return Array.isArray(items)
      ? items.filter((i) => i && typeof i.hash === 'string' && i.hash.startsWith('#/'))
      : [];
  } catch {
    return [];
  }
}

function save(items) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage not available: history simply stays in memory for this page view.
  }
  listeners.forEach((fn) => fn(items));
}

/** Add an entry at the top. The same calculation is moved up instead of duplicated. */
export function addToHistory({ tool, toolTitle, label, hash }) {
  const items = loadHistory().filter((item) => item.hash !== hash);
  items.unshift({ tool, toolTitle, label, hash, time: Date.now() });
  save(items.slice(0, MAX_ITEMS));
}

export function clearHistory() {
  save([]);
}

export function onHistoryChange(fn) {
  listeners.add(fn);
}
