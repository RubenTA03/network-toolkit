// Shared list of findings ("ok", "info", "warning") used by the two email tools.
import { mark, t } from '../lib/i18n.js';
import { badge, h } from './dom.js';

const LEVELS = {
  ok: { variant: 'ok', label: mark('OK') },
  info: { variant: 'neutral', label: mark('Note') },
  warning: { variant: 'danger', label: mark('Review') },
};

export function findingsList(findings, title) {
  return h('section', { class: 'panel findings', attrs: { 'aria-label': title } },
    h('h2', { class: 'section-title', text: title }),
    h('ul', { class: 'findings-list' }, findings.map((finding) =>
      h('li', { class: `finding finding-${finding.level}` },
        badge(t(LEVELS[finding.level].label), LEVELS[finding.level].variant),
        h('span', { text: finding.text })))));
}
