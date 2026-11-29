import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

export function NotFound() {
  const { t } = useTranslation();
  return (
    <div className="py-12">
      <h1 className="text-2xl font-bold">{t('notFound.title')}</h1>
      <p className="mt-2 text-ink-2">{t('notFound.body')}</p>
      <Link to="/plan" className="mt-4 inline-block font-semibold text-accent underline">
        {t('notFound.home')}
      </Link>
    </div>
  );
}

export function RouteError() {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto max-w-xl p-8">
      <h1 className="text-2xl font-bold">{t('state.errorTitle')}</h1>
      <p className="mt-2">{t('errors.unknown')}</p>
      <a href="/plan" className="mt-4 inline-block font-semibold text-accent underline">
        {t('notFound.home')}
      </a>
    </div>
  );
}
