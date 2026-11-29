import { useTranslation } from 'react-i18next';
import { DATA_SOURCES } from './sources';

export function DataPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-3xl space-y-4">
      <header>
        <h1 className="text-2xl font-bold">{t('data.title')}</h1>
        <p className="mt-1 text-ink-2">{t('data.intro')}</p>
      </header>
      <ul
        className="divide-y divide-line rounded-card border border-line bg-surface"
        data-testid="data-sources"
      >
        {DATA_SOURCES.map((s) => (
          <li key={s.id} className="p-4">
            <h2 className="font-semibold">
              <a href={s.url} target="_blank" rel="noreferrer" className="text-accent underline">
                {s.name}
              </a>
            </h2>
            <p className="mt-1 text-sm text-ink-2">{t(`data.source.${s.id}`)}</p>
            <p className="mt-1 text-sm">
              {t('data.licence')}:{' '}
              <a href={s.licenceUrl} target="_blank" rel="noreferrer" className="underline">
                {s.licence}
              </a>
            </p>
          </li>
        ))}
      </ul>
      <p className="text-sm text-ink-2">{t('data.noThirdParty')}</p>
    </article>
  );
}
