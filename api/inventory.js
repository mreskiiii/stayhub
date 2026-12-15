import * as amadeus from './amadeus.js';
import { nuiteeSource, searchNuitee } from './nuitee.js';

if (nuiteeSource && amadeus.source !== 'offline')
  throw Error('Configure only one hotel inventory provider.');
export const source = nuiteeSource || amadeus.source;
export const demoAllowed = !nuiteeSource && amadeus.demoAllowed;
export const searchRates = nuiteeSource ? searchNuitee : amadeus.searchAmadeus;
