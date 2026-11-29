import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { input } from '../../components/styles';
import { useLocalized, useLanguage } from '../../lib/i18n';
import { formatNumber } from '../../lib/format';
import { useSummits, type SummitRef } from './api';

function SummitList({ items, testId }: { items: SummitRef[]; testId: string }) {
  const { t } = useTranslation();
  const loc = useLocalized();
  const lang = useLanguage();
  return (
    <ul className="divide-y divide-line" data-testid={testId}>
      {items.map((s) => (
        <li key={s.id}>
          <Link
            to={`/summits/${s.id}`}
            className="flex min-h-touch items-center justify-between gap-3 py-3 hover:bg-accent-soft"
          >
            <span>
              <span className="block font-semibold">{loc(s.names)}</span>
              <span className="text-sm text-ink-2">{loc(s.region)}</span>
            </span>
            <span className="font-mono text-sm font-semibold">
              {formatNumber(s.altM, lang)} m<span className="sr-only"> — {t('summits.open')}</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function SummitsPage() {
  const { t } = useTranslation();
  const [q, setQ] = useState('');
  const searchId = useId();
  const search = useSummits({ q });
  const featured = useSummits({ featured: true });
  const searching = q.trim().length > 0;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">{t('summits.title')}</h1>
        <p className="text-sm text-ink-2">{t('summits.subtitle')}</p>
      </div>
      <form role="search" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor={searchId} className="mb-1 block text-sm font-semibold">
          {t('summits.search.label')}
        </label>
        <input
          id={searchId}
          type="search"
          className={input}
          placeholder={t('summits.search.placeholder')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          autoComplete="off"
        />
      </form>

      {searching ? (
        <Card title={t('summits.results')} titleId="results-title">
          {search.isLoading ? <Loading /> : null}
          {search.error ? (
            <ErrorState error={search.error} onRetry={() => void search.refetch()} />
          ) : null}
          {search.data ? (
            search.data.items.length === 0 ? (
              <p className="text-sm text-ink-2">{t('summits.noResults')}</p>
            ) : (
              <SummitList items={search.data.items} testId="search-results" />
            )
          ) : null}
        </Card>
      ) : null}

      <Card title={t('summits.featured')} titleId="featured-title">
        {featured.isLoading ? <Loading /> : null}
        {featured.error ? (
          <ErrorState error={featured.error} onRetry={() => void featured.refetch()} />
        ) : null}
        {featured.data ? <SummitList items={featured.data.items} testId="featured-list" /> : null}
      </Card>
      {featured.data ? <Sources meta={featured.data.meta} /> : null}
    </div>
  );
}
