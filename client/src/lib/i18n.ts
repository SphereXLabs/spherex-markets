import en from '../i18n/en.json';

export type Lang = 'tr' | 'en';

const KEY = 'spherex-lang';
const dict = en as Record<string, string>;

function stored(): Lang {
  try { return localStorage.getItem(KEY) === 'en' ? 'en' : 'tr'; } catch { return 'tr'; }
}

let lang: Lang = stored();

export const getLang = () => lang;
export const locale = () => (lang === 'en' ? 'en-US' : 'tr-TR');

export function setLang(next: Lang) {
  lang = next;
  try { localStorage.setItem(KEY, next); } catch { /* private mode */ }
}

const NUMBER = /-?\d+(?:[.,]\d+)?/g;

/**
 * Turkish text is the key; `en.json` holds the translations.
 * Numbers may vary: "12 haber" is looked up as "# haber" and refilled.
 */
export function tr(text: string): string {
  if (lang === 'tr' || !text) return text;
  if (dict[text] !== undefined) return dict[text];
  const pattern = dict[text.replace(NUMBER, '#')];
  if (pattern === undefined) return text;
  const numbers = text.match(NUMBER) || [];
  let i = 0;
  return pattern.replace(/#/g, () => numbers[i++] ?? '');
}
