"use client";

import { NextIntlClientProvider } from "next-intl";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { defaultLocale, localeDirections } from "@/lib/i18n/config";
import en from "@/lib/i18n/messages/en.json";
import ar from "@/lib/i18n/messages/ar.json";
import studioEn from "@/lib/i18n/messages/studio/en";
import studioAr from "@/lib/i18n/messages/studio/ar";

// AI Studio keeps one message file per feature (src/lib/i18n/messages/studio/<locale>/*.json),
// exposed as useTranslations("Studio.<feature>").
const messagesByLocale = {
  en: { ...en, Studio: studioEn },
  ar: { ...ar, Studio: studioAr },
};

const LocaleContext = createContext(null);

export function LocaleProvider({ children }) {
  const [locale, setLocale] = useState(defaultLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = localeDirections[locale];
  }, [locale]);

  const value = useMemo(() => ({ locale, setLocale }), [locale]);

  return (
    <LocaleContext.Provider value={value}>
      <NextIntlClientProvider
        locale={locale}
        messages={messagesByLocale[locale]}
        timeZone="Asia/Riyadh"
      >
        {children}
      </NextIntlClientProvider>
    </LocaleContext.Provider>
  );
}

export function useLocaleSwitcher() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocaleSwitcher must be used within a LocaleProvider");
  }
  return context;
}
