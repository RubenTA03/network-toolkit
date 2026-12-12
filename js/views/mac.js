// View: MAC address formatter and validator.
import { describeMac, parseMac } from '../lib/mac.js';
import { t } from '../lib/i18n.js';
import { badge, callout, exampleButtons, h, render, reportInputError, resultItem, setFieldError, wireForm } from '../ui/dom.js';

const $ = (id) => document.getElementById(id);
const EXAMPLES = ['00:1A:2B:3C:4D:5E', '001a.2b3c.4d5e', 'DA-A1-19-5B-02-7C', '01:00:5e:00:00:fb', 'ff:ff:ff:ff:ff:ff'];

let ctx;
let input;

export const macView = {
  id: 'mac',
  title: 'MAC address',

  init(context) {
    ctx = context;
    input = $('mac-input');
    wireForm($('mac-form'), [input], run);
    exampleButtons($('mac-examples'), EXAMPLES, (example) => {
      input.value = example;
      run('commit');
    });
  },

  load(params) {
    input.value = params.get('q') ?? EXAMPLES[0];
    run('load');
  },
};

function run(mode) {
  let bytes;
  try {
    bytes = parseMac(input.value);
  } catch (error) {
    if (reportInputError(input, error, mode)) {
      render($('mac-results'));
      $('mac-summary').textContent = '';
    }
    return;
  }
  setFieldError(input, null);
  const info = describeMac(bytes);
  show(info);
  ctx.updateUrl({ q: info.formats.colonUpper });
  if (mode !== 'load') ctx.remember(info.formats.colonUpper);
}

function show(info) {
  const f = info.formats;
  $('mac-summary').textContent = `${f.colonUpper} · ${t(info.castType)} · ${t(info.adminType)}`;

  render($('mac-results'),
    info.isZero && callout(t('00:00:00:00:00:00 is not a real interface address; it usually means "unknown" or a driver problem.'), 'warning'),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('Colon (Linux, macOS)'), f.colon),
      resultItem(t('Colon, upper case'), f.colonUpper),
      resultItem(t('Hyphen (Windows)'), f.hyphen),
      resultItem(t('Dotted (Cisco)'), f.cisco),
      resultItem(t('Bare hex'), f.bare),
      resultItem(t('OUI (vendor prefix)'), info.oui, {
        note: info.isLocal
          ? t('Locally administered: the first 3 bytes do not identify a vendor.')
          : t('First 3 bytes, assigned by the IEEE to the manufacturer. Look it up in the IEEE OUI registry.'),
      }),
    ),
    h('dl', { class: 'results-grid panel' },
      resultItem(t('I/G bit (bit 0 of first byte)'), t(info.castType), {
        copy: false, mono: false,
        valueNode: h('span', {}, badge(info.isMulticast ? t('group') : t('individual'), info.isMulticast ? 'special' : 'public'), ' ', t(info.castType)),
        note: t('Multicast and broadcast frames are delivered to many interfaces; a real NIC address is always unicast.'),
      }),
      resultItem(t('U/L bit (bit 1 of first byte)'), t(info.adminType), {
        copy: false, mono: false,
        valueNode: h('span', {}, badge(info.isLocal ? t('local') : t('universal'), info.isLocal ? 'private' : 'neutral'), ' ', t(info.adminType)),
        note: t('Phones and laptops use random, locally administered MACs on Wi-Fi for privacy; virtual machines often do too.'),
      }),
      resultItem(t('Modified EUI-64 interface ID'), info.eui64, { note: t('ff:fe inserted in the middle and the U/L bit flipped (RFC 4291).') }),
      resultItem(t('IPv6 link-local (SLAAC, EUI-64)'), info.linkLocal, { note: t('Modern systems usually prefer random interface IDs instead.') }),
    ),
  );
}
