import { test } from 'node:test';
import assert from 'node:assert/strict';

// Minimal in-memory stand-in for the browser's localStorage.
const store = new Map();
globalThis.localStorage = {
  getItem: (key) => (store.has(key) ? store.get(key) : null),
  setItem: (key, value) => store.set(key, String(value)),
};

const { loadHistory } = await import('../js/ui/history.js');

test('history keeps only in-app #/ links, so a tampered entry cannot become a javascript: link', () => {
  store.set('network-toolkit.history.v1', JSON.stringify([
    { tool: 'subnet', label: 'ok', hash: '#/subnet?q=10.0.0.1%2F24' },
    { tool: 'subnet', label: 'bad', hash: 'javascript:alert(1)' },
    { tool: 'subnet', label: 'bad', hash: 'https://example.com/' },
    { tool: 'subnet', label: 'bad', hash: 42 },
    null,
  ]));
  assert.deepEqual(loadHistory().map((i) => i.label), ['ok']);
});

test('history survives broken storage content', () => {
  store.set('network-toolkit.history.v1', '{not json');
  assert.deepEqual(loadHistory(), []);
});
