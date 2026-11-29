import { useTranslation } from 'react-i18next';
import { Icon } from '../../ui/Icon';
import { Card, Notice, PageHeader } from '../../ui/primitives';
import { DATA_SOURCES } from './sources';

/** Data sources and licences (§9 /data, §7.2). */
export function DataPage() {
  const { t } = useTranslation();
  return (
    <article className="mx-auto max-w-4xl space-y-5">
      <PageHeader eyebrow={t('info.eyebrow')} title={t('data.title')}>
        {t('data.intro')}
      </PageHeader>
      <ul className="grid gap-3 sm:grid-cols-2" data-testid="data-sources">
        {DATA_SOURCES.map((s) => (
          <li key={s.id}>
            <Card className="h-full">
              <h2 className="font-bold">
                <a
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-accent hover:underline"
                >
                  {s.name}
                  <Icon name="link" size={14} />
                </a>
              </h2>
              <p className="mt-1 text-sm text-ink-2">{t(`data.source.${s.id}`)}</p>
              <p className="mt-2 text-xs text-muted">
                {t('data.licence')}:{' '}
                <a href={s.licenceUrl} target="_blank" rel="noreferrer" className="underline">
                  {s.licence}
                </a>
              </p>
            </Card>
          </li>
        ))}
      </ul>
      <Notice icon="info">{t('data.noThirdParty')}</Notice>
    </article>
  );
}
