import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LANGUAGES, useLanguage } from '../lib/i18n';

interface NavItem {
  to: string;
  key: string;
  icon: string;
}

const HEADER_NAV: NavItem[] = [
  { to: '/plan', key: 'nav.plan', icon: '⛰' },
  { to: '/summits', key: 'nav.decide', icon: '◐' },
  { to: '/briefing', key: 'nav.briefing', icon: '☰' },
  { to: '/safety', key: 'nav.safety', icon: '⚑' },
  { to: '/help', key: 'nav.help', icon: '✚' },
  { to: '/saved', key: 'nav.saved', icon: '★' },
];

/** Mobile bottom tab bar: Plan · Decide · Safety · Help (PLAN §8). */
const TABS: NavItem[] = [
  { to: '/plan', key: 'nav.plan', icon: '⛰' },
  { to: '/summits', key: 'nav.decide', icon: '◐' },
  { to: '/safety', key: 'nav.safety', icon: '⚑' },
  { to: '/help', key: 'nav.help', icon: '✚' },
];

function LanguageToggle({ dark }: { dark: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = useLanguage();
  return (
    <div
      role="group"
      aria-label={t('nav.language')}
      className="flex overflow-hidden rounded-button border border-current"
    >
      {LANGUAGES.map((l) => {
        const active = l === lang;
        const activeCls = dark ? 'bg-help-accent text-help-bg' : 'bg-accent text-white';
        return (
          <button
            key={l}
            type="button"
            lang={l}
            aria-pressed={active}
            onClick={() => void i18n.changeLanguage(l)}
            className={`min-h-touch min-w-touch px-2 text-sm font-semibold ${active ? activeCls : ''}`}
          >
            {t(`nav.lang.${l}`)}
          </button>
        );
      })}
    </div>
  );
}

export function Layout() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const dark = pathname.startsWith('/help');

  useEffect(() => {
    document.body.classList.toggle('bg-help-bg', dark);
    document.body.classList.toggle('bg-bg', !dark);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', dark ? '#0F1512' : '#155E4B');
  }, [dark]);

  const headerCls = dark
    ? 'bg-help-surface border-help-line text-help-text'
    : 'bg-surface border-line text-ink';

  return (
    <div
      className={`min-h-screen ${dark ? 'bg-help-bg text-help-text' : 'bg-bg text-ink'}`}
      data-theme={dark ? 'help-dark' : 'light'}
    >
      <a href="#main" className="skip-link">
        {t('nav.skip')}
      </a>
      <header data-app-header className={`sticky top-0 z-20 border-b ${headerCls}`}>
        <div className="mx-auto flex h-14 max-w-page items-center gap-4 px-4">
          <Link
            to="/plan"
            className="flex min-h-touch items-center gap-2 font-extrabold tracking-tight"
          >
            <span
              aria-hidden="true"
              className={`flex h-8 w-8 items-center justify-center rounded-button ${dark ? 'bg-help-accent text-help-bg' : 'bg-accent text-white'}`}
            >
              ▲
            </span>
            <span>zlAPI</span>
          </Link>
          <nav
            aria-label={t('nav.main')}
            className="hidden flex-1 md:block"
            data-testid="header-nav"
          >
            <ul className="flex gap-1">
              {HEADER_NAV.map((item) => (
                <li key={item.to}>
                  <NavLink
                    to={item.to}
                    className={({ isActive }) =>
                      `flex min-h-touch items-center rounded-button px-3 text-sm font-semibold ${
                        isActive
                          ? dark
                            ? 'bg-help-line text-help-accent'
                            : 'bg-accent-soft text-accent'
                          : dark
                            ? 'text-help-text hover:bg-help-line'
                            : 'text-ink-2 hover:bg-accent-soft'
                      } ${item.to === '/help' && !dark ? 'text-emergency' : ''}`
                    }
                  >
                    {t(item.key)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto md:ml-0">
            <LanguageToggle dark={dark} />
          </div>
        </div>
      </header>

      <main id="main" tabIndex={-1} className="mx-auto max-w-page px-4 pb-28 pt-4 md:pb-10">
        <Outlet />
      </main>

      <footer
        data-app-footer
        className={`mx-auto max-w-page px-4 pb-28 text-sm md:pb-8 ${dark ? 'text-help-muted' : 'text-muted'}`}
      >
        <nav aria-label={t('nav.footer')}>
          <ul className="flex flex-wrap gap-x-4">
            {(['about', 'data', 'disclaimer', 'saved'] as const).map((p) => (
              <li key={p}>
                <Link to={`/${p}`} className="inline-flex min-h-touch items-center underline">
                  {t(`nav.${p}`)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </footer>

      <nav
        data-tabbar
        data-testid="tab-bar"
        aria-label={t('nav.tabs')}
        className={`fixed inset-x-0 bottom-0 z-30 h-tabbar border-t md:hidden ${headerCls}`}
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <ul className="grid h-full grid-cols-4">
          {TABS.map((tab) => (
            <li key={tab.to}>
              <NavLink
                to={tab.to}
                className={({ isActive }) =>
                  `flex h-full flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
                    tab.to === '/help'
                      ? dark
                        ? 'text-help-accent'
                        : 'text-emergency'
                      : isActive
                        ? dark
                          ? 'text-help-accent'
                          : 'text-accent'
                        : dark
                          ? 'text-help-muted'
                          : 'text-muted'
                  }`
                }
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  {tab.icon}
                </span>
                {t(tab.key)}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
