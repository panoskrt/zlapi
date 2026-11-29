import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../components/Card';
import { Disclaimer } from '../../components/Disclaimer';
import { ErrorState, Loading } from '../../components/QueryState';
import { Sources } from '../../components/Sources';
import { StatTile } from '../../components/StatTile';
import { Warnings } from '../../components/Warnings';
import { compassPoint, coordinateFormats, type CoordinateFormats } from '../../lib/geo/coords';
import { useGeolocation } from '../../lib/geo/useGeolocation';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { formatDateTime, formatDuration, formatNumber } from '../../lib/format';
import { requestPersistentStorage } from '../../lib/offline/store';
import { useLatestRescue } from '../saved/api';
import { useRescueContext, type RescueContext } from './api';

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

const darkBtn =
  'inline-flex min-h-touch items-center justify-center gap-2 rounded-button border border-help-line bg-help-bg px-4 text-sm font-semibold text-help-text hover:border-help-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-help-accent';

function PositionCard({
  formats,
  altM,
  accuracyM,
  source,
}: {
  formats: CoordinateFormats;
  altM: number | null;
  accuracyM: number | null;
  source: 'device' | 'saved';
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const [copied, setCopied] = useState(false);
  const shareText = t('help.position.smsBody', {
    decimal: formats.decimal,
    egsa: formats.egsa87.text,
  });
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const rows: [string, string][] = [
    [t('help.position.decimal'), formats.decimal],
    [t('help.position.dms'), formats.dms],
    [t('help.position.egsa87'), formats.egsa87.text],
    [t('help.position.utm'), formats.utm.text],
    [
      t('help.position.altitude'),
      altM === null ? t('help.position.unknown') : `${formatNumber(altM, lang)} m`,
    ],
    [
      t('help.position.accuracy'),
      accuracyM === null ? t('help.position.unknown') : `± ${formatNumber(accuracyM, lang)} m`,
    ],
  ];
  return (
    <Card tone="dark" title={t('help.position.title')} titleId="pos-title">
      {source === 'saved' ? (
        <p className="mb-2 text-xs text-help-muted">{t('help.position.fromSaved')}</p>
      ) : null}
      <dl className="divide-y divide-help-line" data-testid="position">
        {rows.map(([k, v]) => (
          <div key={k} className="flex flex-wrap justify-between gap-2 py-2">
            <dt className="text-sm text-help-muted">{k}</dt>
            <dd className="font-mono text-sm font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={darkBtn} onClick={() => void copy()}>
          {copied ? t('help.position.copied') : t('help.position.copy')}
        </button>
        <a
          className={darkBtn}
          href={`sms:?body=${encodeURIComponent(shareText)}`}
          data-testid="sms-link"
        >
          {t('help.position.sms')}
        </a>
      </div>
    </Card>
  );
}

function NearestList({ rescue }: { rescue: RescueContext }) {
  const { t } = useTranslation();
  const loc = useLocalized();
  const lang = useLanguage();
  return (
    <Card tone="dark" title={t('help.nearest.title')} titleId="nearest-title">
      <ul className="divide-y divide-help-line" data-testid="nearest">
        {rescue.nearest.map((n) => (
          <li key={`${n.kind}-${n.id}`} className="py-2.5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span>
                <span className="block text-xs uppercase tracking-wide text-help-accent">
                  {t(`help.nearest.kind.${n.kind}`)}
                </span>
                <span className="font-semibold">{loc(n.names)}</span>
                {n.staffed !== null ? (
                  <span className="ml-2 text-xs text-help-muted">
                    {n.staffed ? t('help.nearest.staffed') : t('help.nearest.unstaffed')}
                  </span>
                ) : null}
              </span>
              <span className="font-mono text-sm">
                {formatNumber(n.distanceKm, lang, 1)} km · {formatNumber(n.bearingDeg, lang)}°{' '}
                {t(`compass.${compassPoint(n.bearingDeg)}`)} · ~{formatDuration(n.estMinutes, t)}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-help-muted">{t('help.nearest.note')}</p>
    </Card>
  );
}

function RescueTiles({ rescue }: { rescue: RescueContext }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const [lo, hi] = rescue.rescueEstimate.groundHours;
  return (
    <section aria-labelledby="rescue-title" className="flex flex-col gap-2">
      <h2 id="rescue-title" className="text-base font-semibold">
        {t('help.rescue.title')}
      </h2>
      <dl className="grid grid-cols-2 gap-3">
        <StatTile
          tone="dark"
          label={t('help.rescue.signal')}
          value={t('help.rescue.coverageUnknown')}
        />
        <StatTile
          tone="dark"
          label={t('help.rescue.ground')}
          value={
            lo !== undefined && hi !== undefined
              ? `${formatNumber(lo, lang, 1)}–${formatNumber(hi, lang, 1)}`
              : '–'
          }
          unit={t('units.h')}
          hint={t(`help.rescue.helicopter.${rescue.rescueEstimate.helicopter}`)}
        />
      </dl>
      <p className="text-xs text-help-muted">{t('help.rescue.provisional')}</p>
      <Disclaimer tone="dark" />
    </section>
  );
}

export function HelpPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const online = useOnline();
  const geo = useGeolocation({ watch: true, auto: true });
  const saved = useLatestRescue();

  useEffect(() => {
    void requestPersistentStorage();
  }, []);

  const device = geo.position;
  const live = useRescueContext(
    device && online ? { lat: device.lat, lon: device.lon, alt: device.alt } : null,
  );
  const savedTrip = saved.data ?? null;
  const rescue = live.data ?? savedTrip?.rescue ?? null;

  const formats: CoordinateFormats | null = device
    ? coordinateFormats(device.lat, device.lon)
    : rescue
      ? rescue.position.formats
      : null;
  const altM = device?.alt ?? rescue?.position.altM ?? null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4" data-testid="help-page">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t('help.title')}</h1>
        <p
          className="rounded-pill border border-help-line bg-help-surface px-3 py-1 text-xs font-semibold"
          data-testid="offline-badge"
          role="status"
        >
          <span aria-hidden="true">{online ? '● ' : '○ '}</span>
          {online ? t('help.badge.online') : t('help.badge.offline')}
          {savedTrip?.rescueSavedAt
            ? ` · ${t('help.badge.saved', { time: formatDateTime(savedTrip.rescueSavedAt, lang) })}`
            : ''}
        </p>
      </div>

      <a
        href="tel:112"
        className="flex min-h-[88px] items-center justify-center gap-3 rounded-panel bg-emergency px-6 text-2xl font-extrabold text-white shadow-lg focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-help-accent"
        data-testid="call-112"
      >
        <span aria-hidden="true">✆</span>
        {t('help.call112')}
      </a>
      <p className="text-sm text-help-muted">{t('help.call112Hint')}</p>

      {geo.status === 'pending' && !device ? (
        <Loading tone="dark" label={t('geo.locating')} />
      ) : null}
      {geo.status === 'denied' || geo.status === 'unavailable' ? (
        <p
          role="status"
          className="rounded-card border border-help-line bg-help-surface p-3 text-sm"
        >
          {t(`geo.${geo.status}`)}{' '}
          <button
            type="button"
            className="ml-1 min-h-touch font-semibold text-help-accent underline"
            onClick={geo.request}
          >
            {t('actions.retry')}
          </button>
        </p>
      ) : null}

      {formats ? (
        <PositionCard
          formats={formats}
          altM={altM}
          accuracyM={device?.accuracyM ?? null}
          source={device ? 'device' : 'saved'}
        />
      ) : null}

      {savedTrip && !live.data ? (
        <p className="text-sm text-help-muted" data-testid="saved-context">
          {t('help.savedContext', {
            name: savedTrip.name,
            time: savedTrip.rescueSavedAt ? formatDateTime(savedTrip.rescueSavedAt, lang) : '–',
          })}
        </p>
      ) : null}

      {live.isLoading ? <Loading tone="dark" /> : null}
      {live.error && !rescue ? (
        <ErrorState tone="dark" error={live.error} onRetry={() => void live.refetch()} />
      ) : null}

      {rescue ? (
        <>
          <NearestList rescue={rescue} />
          <RescueTiles rescue={rescue} />
          <Warnings tone="dark" codes={rescue.meta.warnings} />
          <Sources tone="dark" meta={rescue.meta} />
        </>
      ) : !formats && geo.status !== 'pending' ? (
        <p className="text-sm text-help-muted">{t('help.noPosition')}</p>
      ) : null}
    </div>
  );
}
