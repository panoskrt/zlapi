import { useTranslation } from "react-i18next";
import { NavLink, Outlet, useLocation } from "react-router";
import { supportedLanguages } from "../lib/i18n";

const navigation = [
  { to: "/plan", key: "navigation.plan" },
  { to: "/summits", key: "navigation.decide" },
  { to: "/safety", key: "navigation.safety" },
  { to: "/help", key: "navigation.help" },
] as const;

export function ApplicationLayout() {
  const { t, i18n } = useTranslation();
  const location = useLocation();

  async function toggleLanguage() {
    const nextLanguage = i18n.resolvedLanguage === "el" ? "en" : "el";
    await i18n.changeLanguage(nextLanguage);
  }

  return (
    <div
      className={
        location.pathname === "/help"
          ? "app-shell help-theme min-h-screen"
          : "app-shell min-h-screen"
      }
    >
      <header className="site-header">
        <NavLink className="brand" to="/plan">
          <span className="brand-mark" aria-hidden="true">
            Z
          </span>
          <span>zlAPI</span>
        </NavLink>
        <nav className="desktop-nav" aria-label={t("navigation.primary")}>
          {navigation.map((item) => (
            <NavLink
              className={({ isActive }) =>
                isActive ? "nav-link active" : "nav-link"
              }
              key={item.to}
              to={item.to}
            >
              {t(item.key)}
            </NavLink>
          ))}
        </nav>
        <button
          className="language-toggle"
          type="button"
          onClick={toggleLanguage}
          aria-label={`${i18n.resolvedLanguage === "el" ? "ΕΛ" : "EN"} ${t("navigation.changeLanguage")}`}
        >
          {i18n.resolvedLanguage === "el" ? "ΕΛ" : "EN"}
        </button>
      </header>
      <main className="page-container">
        <Outlet />
      </main>
      <nav className="mobile-tabs" aria-label={t("navigation.primary")}>
        {navigation.map((item) => (
          <NavLink
            className={({ isActive }) =>
              isActive ? "tab-link active" : "tab-link"
            }
            key={item.to}
            to={item.to}
          >
            <span className="tab-icon" aria-hidden="true">
              {item.to === "/plan"
                ? "⌖"
                : item.to === "/summits"
                  ? "△"
                  : item.to === "/safety"
                    ? "◈"
                    : "＋"}
            </span>
            <span>{t(item.key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

export const navigationLanguageCount = supportedLanguages.length;
