import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { createTranslator, toIntlTag, type Locale, type Translator } from '../../shared/i18n';

interface I18nContextValue {
  locale: Locale;
  intlTag: string;
  t: Translator;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'it',
  intlTag: toIntlTag('it'),
  t: createTranslator('it'),
});

export const I18nProvider: React.FC<{ locale: Locale; children: React.ReactNode }> = ({
  locale,
  children,
}) => {
  const value = useMemo(
    () => ({ locale, intlTag: toIntlTag(locale), t: createTranslator(locale) }),
    [locale]
  );

  useEffect(() => {
    // tag completo (es. zh-CN): Chromium sceglie i glifi CJK semplificati in base a lang
    document.documentElement.lang = toIntlTag(locale);
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useT(): Translator {
  return useContext(I18nContext).t;
}

export function useLocale(): { locale: Locale; intlTag: string } {
  const { locale, intlTag } = useContext(I18nContext);
  return { locale, intlTag };
}
