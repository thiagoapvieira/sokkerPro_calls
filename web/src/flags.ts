// Country flags for caption languages (SVGs from flag-icons, MIT: see assets/flags/LICENSE).
// Each flag is its own file, fetched only when it is shown.
const files = import.meta.glob<string>('./assets/flags/*.svg', { eager: true, query: '?url', import: 'default' });
const URLS: Record<string, string> = {};
for (const [path, url] of Object.entries(files)) URLS[path.split('/').pop()!.replace(/\.svg$/, '')] = url;

/** The country most people link with each language. */
const BY_LANG: Record<string, string> = {
  af: 'za', sq: 'al', ar: 'sa', az: 'az', eu: 'es-pv', be: 'by', bn: 'bd', bs: 'ba', bg: 'bg', ca: 'es-ct', zh: 'cn', hr: 'hr',
  cs: 'cz', da: 'dk', nl: 'nl', en: 'us', et: 'ee', fi: 'fi', fr: 'fr', gl: 'es-ga', de: 'de', el: 'gr', gu: 'in', he: 'il',
  hi: 'in', hu: 'hu', id: 'id', it: 'it', ja: 'jp', kn: 'in', kk: 'kz', ko: 'kr', lv: 'lv', lt: 'lt', mk: 'mk', ms: 'my',
  ml: 'in', mr: 'in', no: 'no', fa: 'ir', pl: 'pl', pt: 'br', pa: 'in', ro: 'ro', ru: 'ru', sr: 'rs', sk: 'sk', sl: 'si',
  es: 'es', sw: 'ke', sv: 'se', tl: 'ph', ta: 'in', te: 'in', th: 'th', tr: 'tr', uk: 'ua', ur: 'pk', vi: 'vn', cy: 'gb-wls',
};

/** The flag for a language: the reader's own country when their browser says it (pt-PT, en-GB, es-MX), else the usual one. */
export function flagUrl(lang: string): string {
  for (const tag of navigator.languages?.length ? navigator.languages : [navigator.language]) {
    const [base, region] = String(tag || '').toLowerCase().split(/[-_]/);
    if (base === lang && region && URLS[region]) return URLS[region];
  }
  return URLS[BY_LANG[lang]] || '';
}

export const flagImg = (lang: string, cls = 'flag') => {
  const url = flagUrl(lang);
  return url ? `<img class="${cls}" src="${url}" alt="" width="24" height="18" decoding="async" />` : '';
};
