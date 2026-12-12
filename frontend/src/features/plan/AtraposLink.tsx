import { useTranslation } from 'react-i18next';
import { atraposUrl } from '../../lib/config';
import { Icon } from '../../ui/Icon';

const URL_ = atraposUrl();

/** The atrapos brand mark (its favicon), drawn inline so nothing is fetched from its site. */
function AtraposLogo({ size = 40 }: { size?: number }) {
  return (
    <svg viewBox="0 0 32 32" width={size} height={size} aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#33B5F0" />
      <path
        d="M6 25c4-1.3 5.3-8 9.3-9.3S20.7 18.3 23.3 16 26 8 27.3 5.3"
        fill="none"
        stroke="#04131C"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="5.5" r="2.2" fill="#04131C" />
    </svg>
  );
}

/** Link to the companion atrapos app, at the bottom of the Plan panel. Hidden when not configured. */
export function AtraposLink() {
  const { t } = useTranslation();
  if (!URL_) return null;
  return (
    <a
      href={URL_}
      target="_blank"
      rel="noopener noreferrer"
      className="group mt-6 flex min-h-touch items-center gap-3 rounded-card border border-line bg-surface p-3 transition-colors hover:border-accent"
    >
      <span className="shrink-0">
        <AtraposLogo />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">{t('plan.atrapos.title')}</span>
        <span className="block text-xs text-muted">{t('plan.atrapos.body')}</span>
      </span>
      <Icon name="right" size={18} className="shrink-0 text-muted group-hover:text-accent" />
      <span className="sr-only"> {t('shell.newTab')}</span>
    </a>
  );
}
