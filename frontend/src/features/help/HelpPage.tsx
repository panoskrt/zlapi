import { useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schemas } from '../../api/client';
import { formatDateTime, formatNumber } from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { compassPoint, coordinateFormats } from '../../lib/geo/coords';
import { decodeToLonLat } from '../../lib/geo/polyline';
import { highestPoint, measureLine } from '../../lib/geo/route';
import { useGeolocation } from '../../lib/geo/useGeolocation';
import { useTrip } from '../../state/trip';
import { Icon, type IconName } from '../../ui/Icon';
import { Disclaimer, Sources, Warnings, useErrorMessage } from '../../ui/domain';
import { Spinner, cx } from '../../ui/primitives';
import { useRouteAnalysis } from '../plan/api';
import { useLatestRescue } from '../saved/api';
import { useRescueContext } from './api';

type Source = 'gps' | 'trip' | 'manual' | 'saved';
interface HelpPosition {
  lat: number;
  lon: number;
  alt: number | null;
  accuracyM: number | null;
  source: Source;
}

const KIND_ICON: Record<Schemas['PlaceKind'], IconName> = {
  refuge: 'hut',
  water: 'water',
  helipad: 'heli',
  roadhead: 'road',
};

function useOnline(): boolean {
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

function Panel({
  children,
  className,
  title,
  icon,
}: {
  children: ReactNode;
  className?: string;
  title?: string;
  icon?: IconName;
}) {
  return (
    <section
      className={cx('rounded-panel border border-help-line bg-help-surface p-4 sm:p-5', className)}
    >
      {title ? (
        <h2 className="mb-3 flex items-center gap-2 text-[15px] font-bold text-help-text">
          {icon ? <Icon name={icon} size={18} className="text-help-accent" /> : null}
          {title}
        </h2>
      ) : null}
      {children}
    </section>
  );
}

function DarkButton({
  children,
  icon,
  onClick,
  href,
}: {
  children: ReactNode;
  icon: IconName;
  onClick?: () => void;
  href?: string;
}) {
  const cls =
    'inline-flex min-h-touch items-center justify-center gap-2 rounded-button border border-help-line px-4 text-sm font-semibold text-help-text hover:border-help-accent hover:text-help-accent';
  return href ? (
    <a href={href} className={cls}>
      <Icon name={icon} size={18} />
      {children}
    </a>
  ) : (
    <button type="button" onClick={onClick} className={cls}>
      <Icon name={icon} size={18} />
      {children}
    </button>
  );
}

/** Get help (§9 /help): always dark, works offline, 112 one tap away. */
export function HelpPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const online = useOnline();
  const errorMessage = useErrorMessage();
  const latId = useId();
  const lonId = useId();
  const geo = useGeolocation({ watch: true, auto: true });
  const trip = useTrip();
  const route = useRouteAnalysis(trip.polyline);
  const saved = useLatestRescue();
  const [manual, setManual] = useState<{ lat: string; lon: string } | null>(null);
  const [chosen, setChosen] = useState<Source | null>(null);
  const [copied, setCopied] = useState(false);

  const tripPoint = useMemo(() => {
    if (!route.data) return null;
    return highestPoint(
      measureLine(decodeToLonLat(route.data.polyline), route.data.distanceKm),
      route.data.profile,
    );
  }, [route.data]);
  const savedRescue = saved.data?.rescue ?? null;

  const candidates: Partial<Record<Source, HelpPosition>> = {};
  if (geo.position)
    candidates.gps = {
      lat: geo.position.lat,
      lon: geo.position.lon,
      alt: geo.position.alt,
      accuracyM: geo.position.accuracyM,
      source: 'gps',
    };
  if (tripPoint)
    candidates.trip = {
      lat: tripPoint.pos[1],
      lon: tripPoint.pos[0],
      alt: tripPoint.altM,
      accuracyM: null,
      source: 'trip',
    };
  if (savedRescue)
    candidates.saved = {
      lat: savedRescue.position.lat,
      lon: savedRescue.position.lon,
      alt: savedRescue.position.altM,
      accuracyM: null,
      source: 'saved',
    };
  const mLat = Number(manual?.lat.replace(',', '.'));
  const mLon = Number(manual?.lon.replace(',', '.'));
  if (
    manual &&
    Number.isFinite(mLat) &&
    Number.isFinite(mLon) &&
    mLat >= 34.7 &&
    mLat <= 41.8 &&
    mLon >= 19.3 &&
    mLon <= 29.7
  ) {
    candidates.manual = { lat: mLat, lon: mLon, alt: null, accuracyM: null, source: 'manual' };
  }
  const pos =
    (chosen ? candidates[chosen] : undefined) ??
    candidates.gps ??
    candidates.manual ??
    candidates.trip ??
    candidates.saved ??
    null;

  const rescue = useRescueContext(
    pos && online ? { lat: pos.lat, lon: pos.lon, alt: pos.alt } : null,
  );
  const context = rescue.data ?? (pos?.source === 'saved' || !online ? savedRescue : null);
  const formats = pos ? coordinateFormats(pos.lat, pos.lon) : null;
  const smsBody = formats
    ? t('help.smsBody', { decimal: formats.decimal, egsa: formats.egsa87.text })
    : '';

  const copy = async () => {
    if (!formats) return;
    try {
      await navigator.clipboard.writeText(
        `${formats.decimal}\n${formats.dms}\nΕΓΣΑ87 ${formats.egsa87.text}\nUTM ${formats.utm.text}`,
      );
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 text-help-text">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[28px] font-extrabold tracking-tight">{t('help.title')}</h1>
        <span
          className={cx(
            'inline-flex items-center gap-1.5 rounded-pill border px-3 py-1 text-xs font-semibold',
            online ? 'border-help-line text-help-muted' : 'border-help-accent text-help-accent',
          )}
        >
          <Icon name={online ? 'signal' : 'offline'} size={14} />
          {online
            ? t('help.online')
            : saved.data?.rescueSavedAt
              ? t('help.offlineSaved', { time: formatDateTime(saved.data.rescueSavedAt, lang) })
              : t('help.offline')}
        </span>
      </div>

      <a
        href="tel:112"
        className="flex min-h-[88px] items-center justify-center gap-4 rounded-panel bg-emergency px-6 text-white shadow-lg transition hover:brightness-110 focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-help-accent"
      >
        <Icon name="phone" size={34} strokeWidth={2.2} />
        <span>
          <span className="block text-3xl font-extrabold leading-none">{t('help.call112')}</span>
          <span className="mt-1 block text-sm font-medium text-white">{t('help.call112Sub')}</span>
        </span>
      </a>

      <Panel title={t('help.position.title')} icon="pin">
        {pos && formats ? (
          <>
            <p className="mb-3 text-xs text-help-muted">
              {t(`help.position.source.${pos.source}`)}
              {pos.accuracyM !== null
                ? ` · ${t('help.position.accuracy', { m: formatNumber(pos.accuracyM, lang) })}`
                : ''}
              {geo.status === 'pending' && pos.source !== 'gps' ? ` · ${t('geo.locating')}` : ''}
            </p>
            <p
              className="font-mono text-2xl font-semibold tracking-tight text-help-text sm:text-3xl"
              data-testid="coord-decimal"
            >
              {formats.decimal}
            </p>
            <dl className="mt-3 grid gap-x-6 gap-y-2 font-mono text-sm sm:grid-cols-2">
              <div>
                <dt className="font-sans text-xs text-help-muted">{t('help.position.dms')}</dt>
                <dd>{formats.dms}</dd>
              </div>
              <div>
                <dt className="font-sans text-xs text-help-muted">ΕΓΣΑ87</dt>
                <dd data-testid="coord-egsa">{formats.egsa87.text}</dd>
              </div>
              <div>
                <dt className="font-sans text-xs text-help-muted">UTM</dt>
                <dd>{formats.utm.text}</dd>
              </div>
              <div>
                <dt className="font-sans text-xs text-help-muted">{t('help.position.altitude')}</dt>
                <dd>
                  {pos.alt !== null
                    ? `${formatNumber(pos.alt, lang)} m`
                    : (context?.position.altM ?? null) !== null
                      ? `${formatNumber(context?.position.altM ?? 0, lang)} m`
                      : t('help.position.altUnknown')}
                </dd>
              </div>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              <DarkButton icon={copied ? 'check' : 'copy'} onClick={() => void copy()}>
                {copied ? t('help.copied') : t('help.copy')}
              </DarkButton>
              <DarkButton icon="message" href={`sms:?&body=${encodeURIComponent(smsBody)}`}>
                {t('help.sms')}
              </DarkButton>
            </div>
          </>
        ) : (
          <p className="text-sm text-help-muted">
            {geo.status === 'pending' ? t('geo.locating') : t('help.position.none')}
          </p>
        )}

        <details className="mt-4 rounded-control border border-help-line p-3 text-sm" open={!pos}>
          <summary className="cursor-pointer font-semibold text-help-text">
            {t('help.position.other')}
          </summary>
          <div className="mt-3 flex flex-wrap gap-2">
            {(['gps', 'trip', 'saved'] as const).map((s) =>
              candidates[s] || s === 'gps' ? (
                <button
                  key={s}
                  type="button"
                  aria-pressed={pos?.source === s}
                  onClick={() => {
                    setChosen(s);
                    if (s === 'gps') geo.request();
                  }}
                  className={cx(
                    'min-h-touch rounded-button border px-3 text-xs font-semibold',
                    pos?.source === s
                      ? 'border-help-accent text-help-accent'
                      : 'border-help-line text-help-muted hover:text-help-text',
                  )}
                >
                  {t(`help.position.use.${s}`)}
                </button>
              ) : null,
            )}
          </div>
          {geo.status === 'denied' || geo.status === 'unavailable' ? (
            <p className="mt-2 text-xs text-help-muted">{t(`geo.${geo.status}`)}</p>
          ) : null}
          <div className="mt-3 grid grid-cols-2 gap-2">
            <label htmlFor={latId} className="text-xs text-help-muted">
              {t('help.position.lat')}
              <input
                id={latId}
                inputMode="decimal"
                placeholder="40.08391"
                value={manual?.lat ?? ''}
                onChange={(e) => {
                  setManual((m) => ({ lat: e.target.value, lon: m?.lon ?? '' }));
                  setChosen('manual');
                }}
                className="mt-1 min-h-touch w-full rounded-control border border-help-line bg-help-bg px-3 font-mono text-sm text-help-text"
              />
            </label>
            <label htmlFor={lonId} className="text-xs text-help-muted">
              {t('help.position.lon')}
              <input
                id={lonId}
                inputMode="decimal"
                placeholder="22.36270"
                value={manual?.lon ?? ''}
                onChange={(e) => {
                  setManual((m) => ({ lat: m?.lat ?? '', lon: e.target.value }));
                  setChosen('manual');
                }}
                className="mt-1 min-h-touch w-full rounded-control border border-help-line bg-help-bg px-3 font-mono text-sm text-help-text"
              />
            </label>
          </div>
        </details>
      </Panel>

      <Panel title={t('help.nearest.title')} icon="compass">
        {rescue.isFetching && !context ? (
          <p className="flex items-center gap-2 text-sm text-help-muted">
            <Spinner size={16} /> {t('state.loading')}
          </p>
        ) : context ? (
          <ul className="divide-y divide-help-line">
            {context.nearest.map((n) => (
              <li key={n.kind} className="flex items-center gap-3 py-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-pill bg-help-bg text-help-accent">
                  <Icon name={KIND_ICON[n.kind]} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs text-help-muted">{t(`help.kind.${n.kind}`)}</span>
                  <span className="block truncate font-semibold">{loc(n.names)}</span>
                  {n.staffed !== null ? (
                    <span className="block text-xs text-help-muted">
                      {n.staffed ? t('help.nearest.staffed') : t('help.nearest.unstaffed')}
                    </span>
                  ) : null}
                </span>
                <span className="text-right font-mono text-sm">
                  <span className="block font-semibold">
                    {formatNumber(n.distanceKm, lang, 1)} km
                  </span>
                  <span className="block text-xs text-help-muted">
                    {t(`compass.${compassPoint(n.bearingDeg)}`)} {n.bearingDeg}° · ~{n.estMinutes}′
                  </span>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <div className="text-sm text-help-muted">
            {pos && online && rescue.isError ? (
              <p
                role="alert"
                className="flex flex-wrap items-center gap-x-3 gap-y-1 text-help-text"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Icon name="alert" size={16} className="text-help-accent" />
                  {errorMessage(rescue.error)}
                </span>
                <button
                  type="button"
                  onClick={() => void rescue.refetch()}
                  className="min-h-touch font-semibold text-help-accent underline underline-offset-2"
                >
                  {t('actions.retry')}
                </button>
              </p>
            ) : (
              <p>{online ? t('help.nearest.needPosition') : t('help.nearest.offline')}</p>
            )}
          </div>
        )}
      </Panel>

      <div className="grid gap-4 sm:grid-cols-2">
        <Panel title={t('help.signal.title')} icon="signal">
          <p className="text-lg font-bold">{t('help.signal.unknown')}</p>
          <p className="mt-1 text-sm text-help-muted">{t('help.signal.body')}</p>
        </Panel>
        <Panel title={t('help.rescue.title')} icon="heli">
          {context ? (
            <>
              <p className="font-mono text-2xl font-semibold">
                {t('help.rescue.hours', {
                  min: formatNumber(context.rescueEstimate.groundHours[0] ?? 0, lang, 1),
                  max: formatNumber(context.rescueEstimate.groundHours[1] ?? 0, lang, 1),
                })}
              </p>
              <p className="text-xs text-help-muted">{t('help.rescue.ground')}</p>
              <p className="mt-2 text-sm">
                {t(`help.rescue.heli.${context.rescueEstimate.helicopter}`)}
              </p>
            </>
          ) : (
            <p className="text-sm text-help-muted">
              {pos && online && rescue.isError ? t('help.rescue.failed') : t('help.rescue.none')}
            </p>
          )}
        </Panel>
      </div>

      <Disclaimer dark />
      {context ? (
        <>
          <Warnings codes={context.meta.warnings} dark />
          <Sources meta={context.meta} dark />
        </>
      ) : null}
      <p className="text-xs text-help-muted">{t('help.offlineTip')}</p>
    </div>
  );
}
