import { useId, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { Warnings } from '../../components/Warnings';
import { btnPrimary, btnSecondary, input } from '../../components/styles';
import { buildHash, isDate, isTime, parseHash } from '../../lib/hash';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { formatBytes, formatDay, formatNumber, monthOf, todayInAthens } from '../../lib/format';
import { decodeToLonLat } from '../../lib/geo/polyline';
import { bounds, highestPoint, measureLine } from '../../lib/geo/route';
import { newId } from '../../lib/offline/store';
import { estimateTileBytes, paddedBBox, saveTileArea, type BBox } from '../../lib/offline/tiles';
import { useSaveTrip } from '../saved/api';
import { useBriefing, type Briefing } from './api';
import { ScheduleTimeline, StageCards, VerdictBanner } from './BriefingParts';

function jsonBytes(v: unknown): number {
  return new Blob([JSON.stringify(v)]).size;
}

function SaveOffline({
  briefing,
  params,
}: {
  briefing: Briefing;
  params: { polyline: string; date: string; startTime: string; summitId: string | null };
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const save = useSaveTrip();
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [tileNote, setTileNote] = useState<string | null>(null);

  const bbox: BBox | null = useMemo(() => {
    const b = bounds(decodeToLonLat(briefing.route.polyline));
    return b ? paddedBBox(b) : null;
  }, [briefing.route.polyline]);
  const tiles = bbox ? estimateTileBytes(bbox) : { tiles: 0, bytes: 0 };
  const dataBytes = jsonBytes(briefing);
  const total = dataBytes + tiles.bytes;

  const name = briefing.window
    ? `${loc(briefing.window.summit.names)} · ${formatDay(params.date, lang)}`
    : t('briefing.tripName', {
        km: formatNumber(briefing.route.distanceKm, lang, 1),
        date: formatDay(params.date, lang),
      });

  const onSave = async () => {
    setStatus('saving');
    setTileNote(null);
    try {
      const now = new Date().toISOString();
      const tileBytes = bbox ? await saveTileArea(bbox) : null;
      await save.mutateAsync({
        id: newId(),
        name,
        savedAt: now,
        polyline: params.polyline,
        date: params.date,
        startTime: params.startTime,
        summitId: params.summitId,
        distanceKm: briefing.route.distanceKm,
        briefing,
        rescue: briefing.rescue,
        rescueSavedAt: briefing.rescue ? now : null,
        tileArea: bbox && tileBytes !== null ? { bbox, bytes: tileBytes, savedAt: now } : null,
      });
      if (tileBytes === null) setTileNote(t('briefing.save.noTiles'));
      setStatus('saved');
    } catch {
      setStatus('error');
    }
  };

  return (
    <div className="flex flex-col gap-1">
      <button
        type="button"
        className={btnPrimary}
        onClick={() => void onSave()}
        disabled={status === 'saving'}
      >
        {status === 'saving'
          ? t('briefing.save.saving')
          : t('briefing.save.button', { size: formatBytes(total, lang) })}
      </button>
      <p className="text-xs text-muted" data-testid="save-size">
        {t('briefing.save.size', {
          data: formatBytes(dataBytes, lang),
          tiles: formatBytes(tiles.bytes, lang),
          count: tiles.tiles,
        })}
      </p>
      {status === 'saved' ? (
        <p role="status" className="text-sm font-semibold text-go-text">
          {t('briefing.save.done')}{' '}
          <Link to="/saved" className="underline">
            {t('nav.saved')}
          </Link>
        </p>
      ) : null}
      {tileNote ? <p className="text-xs text-ink-2">{tileNote}</p> : null}
      {status === 'error' ? (
        <p role="alert" className="text-sm text-nogo-text">
          {t('briefing.save.error')}
        </p>
      ) : null}
    </div>
  );
}

export function BriefingPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();
  const dateId = useId();
  const timeId = useId();
  const [copied, setCopied] = useState(false);

  const hash = parseHash(location.hash);
  const polyline = hash.r ?? null;
  const date = isDate(hash.d) ? hash.d : todayInAthens();
  const startTime = isTime(hash.t) ? hash.t : '07:00';
  const summitId = hash.s ?? null;
  const params = polyline ? { polyline, date, startTime, summitId } : null;
  const query = useBriefing(params);
  const briefing = query.data;

  const update = (next: { d?: string; t?: string }) => {
    void navigate(
      {
        hash: buildHash({
          r: polyline ?? undefined,
          d: next.d ?? date,
          t: next.t ?? startTime,
          s: summitId ?? undefined,
        }),
      },
      { replace: true },
    );
  };

  const links = (() => {
    if (!briefing) return { plan: '/plan', safety: '/safety' };
    const line = measureLine(decodeToLonLat(briefing.route.polyline), briefing.route.distanceKm);
    const top = highestPoint(line, briefing.route.profile);
    const safety = top
      ? `/safety?lat=${top.pos[1].toFixed(5)}&lon=${top.pos[0].toFixed(5)}&alt=${Math.round(top.altM)}&month=${monthOf(date)}`
      : '/safety';
    return { plan: `/plan${buildHash({ r: briefing.route.polyline })}`, safety };
  })();

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const sectionWarnings = briefing
    ? (Object.entries(briefing.sections) as [string, string][])
        .filter(([, state]) => state !== 'ok')
        .map(([name]) => `section.degraded.${name}`)
    : [];

  return (
    <div className="print-compact mx-auto flex max-w-5xl flex-col gap-4">
      <nav aria-label={t('nav.breadcrumb')} className="no-print text-sm">
        <ol className="flex flex-wrap items-center gap-1 text-ink-2">
          <li>
            <Link
              to={links.plan}
              className="inline-flex min-h-touch items-center text-accent underline"
            >
              {t('nav.plan')}
            </Link>
          </li>
          <li aria-hidden="true">›</li>
          <li aria-current="page">{t('nav.briefing')}</li>
        </ol>
      </nav>

      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">{t('briefing.title')}</h1>
        {briefing ? (
          <p className="text-sm text-ink-2" data-testid="briefing-meta">
            {t('briefing.meta', {
              date: formatDay(date, lang),
              time: startTime,
              km: formatNumber(briefing.route.distanceKm, lang, 1),
              ascent: formatNumber(briefing.route.ascentM, lang),
            })}
          </p>
        ) : null}
      </header>

      {!polyline ? (
        <div className="rounded-card border border-line bg-surface p-4">
          <p>{t('briefing.noRoute')}</p>
          <Link to="/plan" className={`${btnPrimary} mt-3`}>
            {t('briefing.goPlan')}
          </Link>
        </div>
      ) : (
        <div className="no-print flex flex-wrap items-end gap-3">
          <label htmlFor={dateId} className="text-sm text-ink-2">
            {t('briefing.date')}
            <input
              id={dateId}
              type="date"
              className={`${input} mt-1 w-auto`}
              value={date}
              onChange={(e) => isDate(e.target.value) && update({ d: e.target.value })}
            />
          </label>
          <label htmlFor={timeId} className="text-sm text-ink-2">
            {t('briefing.start')}
            <input
              id={timeId}
              type="time"
              className={`${input} mt-1 w-auto`}
              value={startTime}
              onChange={(e) => isTime(e.target.value) && update({ t: e.target.value })}
            />
          </label>
        </div>
      )}

      {query.isLoading ? <Loading label={t('briefing.loading')} /> : null}
      {query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}

      {briefing && params ? (
        <>
          <div className="no-print flex flex-wrap items-start gap-2" data-testid="briefing-actions">
            <button type="button" className={btnSecondary} onClick={() => void copyLink()}>
              {copied ? t('briefing.copied') : t('briefing.copyLink')}
            </button>
            <button type="button" className={btnSecondary} onClick={() => window.print()}>
              {t('briefing.print')}
            </button>
            <SaveOffline briefing={briefing} params={params} />
          </div>

          <p
            className="rounded-card border border-line bg-accent-soft p-3 text-sm text-ink-2"
            data-testid="advisory"
          >
            {t('briefing.advisory')}
          </p>

          <VerdictBanner briefing={briefing} />
          <Warnings codes={[...briefing.meta.warnings, ...sectionWarnings]} />
          <StageCards briefing={briefing} planLink={links.plan} safetyLink={links.safety} />
          <ScheduleTimeline briefing={briefing} />
          <Sources meta={briefing.meta} />
        </>
      ) : null}
    </div>
  );
}
