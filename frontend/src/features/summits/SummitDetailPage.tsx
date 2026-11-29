import { useId } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { VerdictBadge } from '../../components/Badge';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { Warnings } from '../../components/Warnings';
import { btnSecondary, input } from '../../components/styles';
import { useConfig } from '../config/api';
import { useSavedSummits, useToggleSummit } from '../saved/api';
import { useLanguage, useLocalized } from '../../lib/i18n';
import {
  addDays,
  daysBetween,
  formatDateTime,
  formatDay,
  formatNumber,
  todayInAthens,
} from '../../lib/format';
import { isDate } from '../../lib/hash';
import { useSummit, useSummitWindow, useSummitWindows } from './api';
import {
  ClimatologyCard,
  FactorList,
  HourlyTable,
  isWindowStale,
  VerdictCard,
} from './WindowParts';

const STRIP_DAYS = 5;

function DateStrip({
  id,
  selected,
  horizonDays,
  onSelect,
}: {
  id: string;
  selected: string;
  horizonDays: number;
  onSelect: (date: string) => void;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const today = todayInAthens();
  const days = Array.from({ length: STRIP_DAYS }, (_, i) => addDays(today, i));
  const windows = useSummitWindows(id, days);
  return (
    <nav aria-label={t('summit.dates')}>
      <ul className="grid grid-cols-5 gap-2" data-testid="date-strip">
        {days.map((date, i) => {
          const w = windows[i]?.data;
          const beyond = daysBetween(today, date) >= horizonDays;
          const active = date === selected;
          return (
            <li key={date}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(date)}
                className={`flex min-h-touch w-full flex-col items-center gap-1 rounded-button border px-1 py-2 text-xs ${active ? 'border-accent bg-accent-soft' : 'border-line bg-surface hover:bg-accent-soft'}`}
              >
                <span className="font-semibold">{formatDay(date, lang)}</span>
                {beyond || w?.kind === 'climatology' ? (
                  <span className="text-[11px] text-ink-2">{t('summit.seasonalShort')}</span>
                ) : w ? (
                  <VerdictBadge verdict={w.verdict} className="px-1.5 text-[11px]" />
                ) : (
                  <span className="text-[11px] text-muted">…</span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function SaveSummitButton({
  summit,
}: {
  summit: { id: string; names: { el: string; en: string }; altM: number };
}) {
  const { t } = useTranslation();
  const saved = useSavedSummits();
  const toggle = useToggleSummit();
  const isSaved = saved.data?.some((s) => s.id === summit.id) ?? false;
  return (
    <button
      type="button"
      className={btnSecondary}
      aria-pressed={isSaved}
      onClick={() =>
        toggle.mutate({ summit: { ...summit, savedAt: new Date().toISOString() }, saved: isSaved })
      }
    >
      <span aria-hidden="true">{isSaved ? '★' : '☆'}</span>
      {isSaved ? t('summit.saved') : t('summit.save')}
    </button>
  );
}

export function SummitDetailPage() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const lang = useLanguage();
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const config = useConfig();
  const dateInputId = useId();
  const today = todayInAthens();
  const requested = params.get('date') ?? undefined;
  const date = isDate(requested) ? requested : today;

  const summitQ = useSummit(id);
  const windowQ = useSummitWindow(id, date);
  const summit = summitQ.data?.summit ?? windowQ.data?.summit;
  const w = windowQ.data;
  const stale = w ? isWindowStale(w, windowQ.dataUpdatedAt, config.client.staleAfterHours) : false;

  const select = (d: string) => {
    const next = new URLSearchParams(params);
    next.set('date', d);
    setParams(next, { replace: true });
  };

  if (summitQ.error && !summit) {
    return (
      <div className="mx-auto max-w-3xl">
        <ErrorState error={summitQ.error} onRetry={() => void summitQ.refetch()} />
        <Link to="/summits" className="mt-4 inline-block text-accent underline">
          {t('summit.back')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <nav aria-label={t('nav.breadcrumb')} className="text-sm">
        <Link to="/summits" className="inline-flex min-h-touch items-center text-accent underline">
          {t('summit.back')}
        </Link>
      </nav>

      {summit ? (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{loc(summit.names)}</h1>
            <p className="text-sm text-ink-2">
              <span className="font-mono font-semibold">{formatNumber(summit.altM, lang)} m</span> ·{' '}
              {loc(summit.region)}
            </p>
          </div>
          <SaveSummitButton summit={summit} />
        </header>
      ) : (
        <Loading />
      )}

      {id ? (
        <DateStrip
          id={id}
          selected={date}
          horizonDays={config.client.forecastHorizonDays}
          onSelect={select}
        />
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <label htmlFor={dateInputId} className="text-sm text-ink-2">
          {t('summit.otherDate')}
          <input
            id={dateInputId}
            type="date"
            className={`${input} mt-1 w-auto`}
            min={today}
            value={date}
            onChange={(e) => {
              if (isDate(e.target.value)) select(e.target.value);
            }}
          />
        </label>
        <p className="pb-3 text-xs text-muted">
          {t('summit.horizon', { days: config.client.forecastHorizonDays })}
        </p>
      </div>

      {windowQ.isLoading ? <Loading label={t('summit.loadingWindow')} /> : null}
      {windowQ.error ? (
        <ErrorState error={windowQ.error} onRetry={() => void windowQ.refetch()} />
      ) : null}

      {w ? (
        <div className="flex flex-col gap-4" data-testid="window" data-date={w.date}>
          <VerdictCard window={w} stale={stale} />
          <Warnings codes={w.meta.warnings} />
          {w.kind === 'climatology' ? (
            <ClimatologyCard window={w} />
          ) : (
            <>
              <FactorList factors={w.factors} />
              <HourlyTable window={w} />
            </>
          )}
          <p className="text-xs text-muted" data-testid="freshness">
            {w.forecastIssuedAt
              ? t('summit.freshness', { time: formatDateTime(w.forecastIssuedAt, lang) })
              : t('summit.freshnessClimatology')}
          </p>
          <Sources meta={w.meta} />
        </div>
      ) : null}
    </div>
  );
}
