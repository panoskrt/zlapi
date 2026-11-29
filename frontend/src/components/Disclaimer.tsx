import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

/** Shown next to every go / no-go score and rescue estimate (PLAN §7.2). Text through H1. */
export function Disclaimer({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const color = tone === 'dark' ? 'text-help-muted' : 'text-muted';
  const link = tone === 'dark' ? 'text-help-accent' : 'text-accent';
  return (
    <p className={`text-xs ${color}`} data-testid="disclaimer">
      <span className="font-semibold">{t('disclaimer.shortTitle')}</span> {t('disclaimer.short')}{' '}
      <Link to="/disclaimer" className={`underline ${link}`}>
        {t('disclaimer.readMore')}
      </Link>
    </p>
  );
}
