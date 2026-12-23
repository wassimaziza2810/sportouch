import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { translations } from '../i18n/translations';

const LanguageContext = createContext(null);

const STORAGE_KEY = 'sportouch_lang';

function resolveInitialLang() {
  if (typeof window === 'undefined') return 'fr';
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored === 'fr' || stored === 'ar') return stored;
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('ar')) return 'ar';
  return 'fr';
}

// Lightweight dot-path lookup with {var} interpolation.
function lookup(dict, key) {
  if (!key) return undefined;
  const parts = key.split('.');
  let cur = dict;
  for (const p of parts) {
    if (cur && Object.prototype.hasOwnProperty.call(cur, p)) cur = cur[p];
    else return undefined;
  }
  return cur;
}

export function LanguageProvider({ children }) {
  const [lang, setLangState] = useState(resolveInitialLang);

  const setLang = useCallback((next) => {
    const value = next === 'ar' ? 'ar' : 'fr';
    setLangState(value);
    try {
      window.localStorage.setItem(STORAGE_KEY, value);
    } catch {
      /* ignore */
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'ar' ? 'fr' : 'ar');
  }, [lang, setLang]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = lang === 'ar' ? 'ar' : 'fr';
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    root.classList.toggle('lang-ar', lang === 'ar');
  }, [lang]);

  const t = useCallback(
    (key, vars) => {
      let value = lookup(translations[lang], key);
      if (value === undefined) value = lookup(translations.fr, key);
      if (value === undefined) return key;
      if (typeof value === 'function') value = value(vars);
      if (typeof value === 'string' && vars) {
        return value.replace(/\{(\w+)\}/g, (_, name) =>
          vars[name] !== undefined ? String(vars[name]) : `{${name}}`
        );
      }
      return value;
    },
    [lang]
  );

  const value = useMemo(() => ({ lang, setLang, toggleLang, t }), [lang, setLang, toggleLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used inside LanguageProvider');
  return ctx;
}