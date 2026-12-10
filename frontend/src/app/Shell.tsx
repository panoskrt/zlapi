import { Suspense, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { formatDay } from '../lib/format';
import { useLanguage, type Language } from '../lib/i18n';
import { useTrip } from '../state/trip';
import { Backdrop } from '../ui/Backdrop';
import { Icon, Logo, type IconName } from '../ui/Icon';
import { LoadingBar } from '../ui/LoadingBar';
import { Spinner, cx } from '../ui/primitives';

interface NavItem {
  to: string;
  key: 'plan' | 'decide' | 'safety' | 'help';
  icon: IconName;
}

const NAV: NavItem[] = [
  { to: '/plan', key: 'plan', icon: 'route' },
  { to: '/summits', key: 'decide', icon: 'mountain' },
  { to: '/safety', key: 'safety', icon: 'paw' },
  { to: '/help', key: 'help', icon: 'phone' },
];

function LanguageToggle({ dark }: { dark?: boolean }) {
  const { t, i18n } = useTranslation();
  const lang = useLanguage();
  const set = (l: Language) => void i18n.changeLanguage(l);
  return (
    <div
      role="group"
      aria-label={t('shell.language')}
      className={cx('flex rounded-button border p-0.5', dark ? 'border-help-line' : 'border-line')}
    >
      {(['el', 'en'] as const).map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          onClick={() => set(l)}
          className={cx(
            'min-h-[36px] min-w-[40px] rounded-control px-2 text-xs font-bold transition-colors',
            lang === l
              ? dark
                ? 'bg-help-accent text-help-bg'
                : 'bg-accent text-white'
              : dark
                ? 'text-help-muted hover:text-help-text'
                : 'text-ink-2 hover:text-ink',
          )}
        >
          {l === 'el' ? 'ΕΛ' : 'EN'}
        </button>
      ))}
    </div>
  );
}

/** The current trip, one tap from its briefing. */
function TripChip({ dark }: { dark?: boolean }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const { polyline, name, date, startTime } = useTrip();
  if (!polyline) return null;
  return (
    <Link
      to="/briefing"
      className={cx(
        'group flex min-h-touch min-w-0 items-center gap-2 rounded-button border px-3 text-left text-xs transition-colors',
        dark
          ? 'border-help-line text-help-text hover:border-help-accent'
          : 'border-line bg-surface hover:border-accent',
      )}
    >
      <Icon name="route" size={16} className={dark ? 'text-help-accent' : 'text-accent'} />
      <span className="min-w-0">
        <span className="block truncate font-semibold">{name ?? t('shell.myTrip')}</span>
        <span className={cx('block', dark ? 'text-help-muted' : 'text-muted')}>
          {formatDay(date, lang)} · {startTime}
        </span>
      </span>
      <span
        className={cx(
          'ml-1 hidden rounded-pill px-2 py-0.5 font-semibold sm:inline',
          dark ? 'bg-help-line text-help-accent' : 'bg-accent-soft text-accent',
        )}
      >
        {t('shell.briefing')}
      </span>
    </Link>
  );
}

export function Shell() {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const dark = pathname.startsWith('/help');
  const fullBleed =
    pathname.startsWith('/plan') || pathname === '/summits' || pathname.startsWith('/safety');
  const hasTrip = useTrip((s) => s.polyline !== null);

  // The backdrop is a decorative SVG; keep a matching page colour underneath so text contrast never
  // depends on it (and axe can compute it).
  useEffect(() => {
    document.body.classList.toggle('bg-help-bg', dark);
    return () => document.body.classList.remove('bg-help-bg');
  }, [dark]);

  return (
    <div className={cx('flex min-h-dvh flex-col', dark ? 'text-help-text' : 'text-ink')}>
      <Backdrop dark={dark} />
      <a href="#main" className="skip-link">
        {t('shell.skip')}
      </a>
      <header
        data-app-header
        className={cx(
          'sticky top-0 z-30 border-b backdrop-blur',
          dark ? 'border-help-line bg-help-bg/95' : 'border-line bg-surface/95',
        )}
      >
        <div className="mx-auto flex h-16 max-w-page items-center gap-3 px-4 lg:px-6">
          {/* The name is the visible wordmark (WCAG 2.5.3); it stays readable to screen readers when hidden. */}
          <Link to="/plan" className="flex shrink-0 items-center gap-2.5">
            <Logo size={34} />
            <span className="sr-only leading-tight sm:not-sr-only sm:block lg:sr-only xl:not-sr-only xl:block">
              <span className="block text-[15px] font-extrabold tracking-tight">zlAPI</span>
              <span className={cx('block text-[11px]', dark ? 'text-help-muted' : 'text-muted')}>
                {t('shell.tagline')}
              </span>
            </span>
          </Link>
          <nav
            aria-label={t('shell.mainNav')}
            className="ml-4 hidden lg:block"
            data-testid="header-nav"
          >
            <ul className="flex gap-1">
              {NAV.map((n) => (
                <li key={n.key}>
                  <NavLink
                    to={n.to}
                    className={({ isActive }) =>
                      cx(
                        'flex min-h-touch items-center gap-2 rounded-button px-3 text-sm font-semibold transition-colors',
                        n.key === 'help'
                          ? isActive
                            ? 'bg-emergency text-white'
                            : 'text-emergency hover:bg-[#FDEBDD]'
                          : isActive
                            ? dark
                              ? 'bg-help-line text-help-accent'
                              : 'bg-accent-soft text-accent'
                            : dark
                              ? 'text-help-muted hover:text-help-text'
                              : 'text-ink-2 hover:bg-bg hover:text-ink',
                      )
                    }
                  >
                    <Icon name={n.icon} size={18} />
                    {t(`shell.nav.${n.key}`)}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <div className="hidden min-w-0 xl:block">
              <TripChip dark={dark} />
            </div>
            <Link
              to="/saved"
              aria-label={t('shell.saved')}
              title={t('shell.saved')}
              className={cx(
                'inline-flex min-h-touch min-w-touch items-center justify-center rounded-button',
                dark
                  ? 'text-help-muted hover:text-help-text'
                  : 'text-ink-2 hover:bg-bg hover:text-accent',
              )}
            >
              <Icon name="bookmark" />
            </Link>
            <LanguageToggle dark={dark} />
          </div>
        </div>
        <div
          className={cx(
            'border-t px-4 py-2 xl:hidden',
            dark ? 'border-help-line' : 'border-line',
            !hasTrip && 'hidden',
          )}
        >
          <TripChip dark={dark} />
        </div>
        <LoadingBar dark={dark} />
      </header>

      <main
        id="main"
        className={cx(
          'flex-1 pb-tabbar lg:pb-0',
          fullBleed ? '' : 'mx-auto w-full max-w-page px-4 py-6 lg:px-6 lg:py-8',
        )}
      >
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center text-muted" role="status">
              <Spinner />
              <span className="sr-only">{t('state.loading')}</span>
            </div>
          }
        >
          <Outlet />
        </Suspense>
      </main>

      {fullBleed ? null : (
        <footer
          data-app-footer
          className={cx('border-t pb-tabbar lg:pb-0', dark ? 'border-help-line' : 'border-line')}
        >
          <div
            className={cx(
              'mx-auto flex max-w-page flex-wrap items-center gap-x-5 gap-y-2 px-4 py-5 text-xs lg:px-6',
              dark ? 'text-help-muted' : 'text-muted',
            )}
          >
            <span>{t('shell.footerNote')}</span>
            <nav aria-label={t('shell.footerNav')} className="flex flex-wrap gap-x-4 gap-y-1">
              <Link to="/about" className="hover:underline">
                {t('shell.about')}
              </Link>
              <Link to="/data" className="hover:underline">
                {t('shell.data')}
              </Link>
              <Link to="/disclaimer" className="hover:underline">
                {t('shell.disclaimer')}
              </Link>
              <Link to="/saved" className="hover:underline">
                {t('shell.saved')}
              </Link>
            </nav>
          </div>
        </footer>
      )}

      <nav
        data-tabbar
        aria-label={t('shell.mainNav')}
        className={cx(
          'fixed inset-x-0 bottom-0 z-30 h-tabbar border-t lg:hidden',
          dark ? 'border-help-line bg-help-bg' : 'border-line bg-surface',
        )}
        data-testid="tab-bar"
      >
        <ul className="grid h-full grid-cols-4">
          {NAV.map((n) => (
            <li key={n.key}>
              <NavLink
                to={n.to}
                className={({ isActive }) =>
                  cx(
                    'flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold',
                    n.key === 'help'
                      ? dark
                        ? 'text-help-text' // emergency orange is below 4.5:1 on the dark bar
                        : 'text-emergency'
                      : isActive
                        ? dark
                          ? 'text-help-accent'
                          : 'text-accent'
                        : dark
                          ? 'text-help-muted'
                          : 'text-muted',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span
                      className={cx(
                        'flex h-8 w-14 items-center justify-center rounded-pill',
                        isActive &&
                          (n.key === 'help'
                            ? 'bg-emergency text-white'
                            : dark
                              ? 'bg-help-line'
                              : 'bg-accent-soft'),
                      )}
                    >
                      <Icon name={n.icon} size={20} />
                    </span>
                    {t(`shell.nav.${n.key}`)}
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
