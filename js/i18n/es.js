// Spanish dictionary: English text -> Spanish text. Split by area to keep files small.
// A text missing here is shown in English; tests/i18n.test.js fails if any is missing.
import { ES_PAGE } from './es-page.js';
import { ES_UI } from './es-ui.js';
import { ES_IPV4 } from './es-ipv4.js';
import { ES_SERVICES } from './es-services.js';
import { ES_TOOLS } from './es-tools.js';

export const ES = { ...ES_PAGE, ...ES_UI, ...ES_IPV4, ...ES_SERVICES, ...ES_TOOLS };
