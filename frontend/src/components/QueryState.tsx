import { useTranslation } from 'react-i18next';
import { errorCode } from '../api/errors';

export function Loading({ label, tone = 'light' }: { label?: string; tone?: 'light' | 'dark' }) {
  const { t } = useTranslation();
  const color = tone === 'dark' ? 'text-help-muted' : 'text-muted';
  return (
    <p role="status" aria-live="polite" className={`py-6 text-sm ${color}`}>
      <span className="mr-2 inline-block h-3 w-3 animate-pulse rounded-pill bg-accent align-middle" />
      {label ?? t('state.loading')}
    </p>
  );
}

export function ErrorState({
  error,
  onRetry,
  tone = 'light',
}: {
  error: unknown;
  onRetry?: () => void;
  tone?: 'light' | 'dark';
}) {
  const { t, i18n } = useTranslation();
  const code = errorCode(error);
  const message = i18n.exists(`errors.${code}`) ? t(`errors.${code}`) : t('errors.unknown');
  const box =
    tone === 'dark'
      ? 'border-help-line bg-help-surface text-help-text'
      : 'border-nogo bg-nogo-soft text-nogo-text';
  return (
    <div role="alert" className={`rounded-card border p-4 text-sm ${box}`}>
      <p className="font-semibold">{t('state.errorTitle')}</p>
      <p className="mt-1">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 min-h-touch rounded-button border border-current px-4 font-semibold"
        >
          {t('actions.retry')}
        </button>
      ) : null}
    </div>
  );
}
