import i18n from 'i18next';
import { initReactI18next, useTranslation } from 'react-i18next';
import el from '../../locales/el.json';
import en from '../../locales/en.json';

export const LANGUAGES = ['el', 'en'] as const;
export type Language = (typeof LANGUAGES)[number];

const STORAGE_KEY = 'zlapi.lang';

function storedLanguage(): Language | null {
  try {
    const v = globalThis.localStorage.getItem(STORAGE_KEY);
    return v === 'el' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

export function isLanguage(v: unknown): v is Language {
  return v === 'el' || v === 'en';
}

void i18n.use(initReactI18next).init({
  resources: { el: { translation: el }, en: { translation: en } },
  lng: storedLanguage() ?? 'el',
  fallbackLng: 'el',
  supportedLngs: [...LANGUAGES],
  interpolation: { escapeValue: false },
  returnNull: false,
  initAsync: false,
});

function syncDocument(lng: string): void {
  if (typeof document !== 'undefined') document.documentElement.lang = lng;
}
syncDocument(i18n.language);
i18n.on('languageChanged', (lng) => {
  syncDocument(lng);
  try {
    globalThis.localStorage.setItem(STORAGE_KEY, lng);
  } catch {
    // storage unavailable (private mode): language stays per session
  }
});

export { i18n };

export function currentLanguage(): Language {
  return isLanguage(i18n.language) ? i18n.language : 'el';
}

export interface LocalizedText {
  el: string;
  en: string;
}

/** Picks the data-text variant (`{el,en}` from the server, D-11) for the current UI language. */
export function useLocalized(): (text: LocalizedText | null | undefined) => string {
  const { i18n: inst } = useTranslation();
  const lang: Language = isLanguage(inst.language) ? inst.language : 'el';
  return (text) => (text ? text[lang] || text.el || text.en : '');
}

export function useLanguage(): Language {
  const { i18n: inst } = useTranslation();
  return isLanguage(inst.language) ? inst.language : 'el';
}
