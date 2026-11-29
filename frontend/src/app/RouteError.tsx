import { useTranslation } from 'react-i18next';
import { EmptyState, LinkButton } from '../ui/primitives';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-xl py-10">
      <EmptyState
        as="h1"
        icon="compass"
        title={t('notFound.title')}
        action={
          <LinkButton to="/plan" variant="primary" icon="route">
            {t('notFound.home')}
          </LinkButton>
        }
      >
        {t('notFound.body')}
      </EmptyState>
    </div>
  );
}

/** Router-level crash screen (outside the shell, so it uses a plain link). */
export function RouteError() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">{t('state.errorTitle')}</h1>
      <p className="mt-2 text-ink-2">{t('errors.unknown')}</p>
      <a
        href="/plan"
        className="mt-4 inline-flex min-h-touch items-center rounded-button bg-accent px-4 text-sm font-semibold text-white"
      >
        {t('notFound.home')}
      </a>
    </div>
  );
}
