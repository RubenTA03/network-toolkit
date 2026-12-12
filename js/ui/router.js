// Hash routing: "#/subnet?q=10.0.0.1%2F24".
// The hash is never sent to the server, so this works on any static host (GitHub Pages
// included) and every calculation can be shared by copying the URL.

export function readRoute(hash = location.hash) {
  const match = hash.match(/^#\/([\w-]+)(?:\?(.*))?$/);
  if (!match) return { tool: null, params: new URLSearchParams() };
  return { tool: match[1], params: new URLSearchParams(match[2] ?? '') };
}

export function buildHash(tool, params = {}) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') search.set(key, value);
  }
  const query = search.toString();
  return `#/${tool}${query ? `?${query}` : ''}`;
}

/**
 * Update the URL without adding a browser history entry for every keystroke.
 * replaceState does not fire "hashchange", so the view is not re-rendered.
 */
export function replaceRoute(tool, params) {
  const hash = buildHash(tool, params);
  if (hash !== location.hash) history.replaceState(null, '', hash);
  return hash;
}
