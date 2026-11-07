import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "../locales/en.json";
import el from "../locales/el.json";

export const supportedLanguages = ["el", "en"] as const;

void i18n.use(initReactI18next).init({
  resources: { el: { translation: el }, en: { translation: en } },
  lng: "el",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  returnNull: false,
});

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
});

export default i18n;
