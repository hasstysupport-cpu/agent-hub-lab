import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { getLanguage, setLanguage } from '../services/secure-store';
import { en, TranslationKey } from './en';
import { ar } from './ar';

type Lang = 'en' | 'ar';

interface I18nContextValue {
  lang: Lang;
  isRTL: boolean;
  t: (key: TranslationKey, params?: Record<string, string>) => string;
  setLang: (lang: Lang) => void;
}

const I18nContext = createContext<I18nContextValue>({
  lang: 'en',
  isRTL: false,
  t: (k) => en[k],
  setLang: () => {},
});

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>('en');

  useEffect(() => {
    getLanguage().then((stored) => setLangState(stored));
  }, []);

  const value = useMemo<I18nContextValue>(() => {
    const dict: Record<TranslationKey, string> = lang === 'ar' ? ar : en;
    return {
      lang,
      isRTL: lang === 'ar',
      t: (key, params) => {
        let s = dict[key] || en[key] || key;
        if (params) {
          for (const [k, v] of Object.entries(params)) {
            s = s.replace(`{${k}}`, v);
          }
        }
        return s;
      },
      setLang: (l) => {
        setLangState(l);
        setLanguage(l).catch(() => undefined);
      },
    };
  }, [lang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
