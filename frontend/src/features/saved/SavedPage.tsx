import { useId, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../components/Badge';
import { Card } from '../../components/Card';
import { Loading } from '../../components/QueryState';
import { btnPrimary, btnSecondary } from '../../components/styles';
import { buildHash } from '../../lib/hash';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { formatBytes, formatDateTime, formatDay, formatNumber } from '../../lib/format';
import { exportTrips, type SavedTrip } from '../../lib/offline/store';
import {
  useDeleteTrip,
  useImportTrips,
  useSavedSummits,
  useSavedTrips,
  useToggleSummit,
} from './api';

function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function TripRow({ trip }: { trip: SavedTrip }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const remove = useDeleteTrip();
  const [confirming, setConfirming] = useState(false);
  const hash = buildHash({
    r: trip.polyline,
    d: trip.date,
    t: trip.startTime,
    s: trip.summitId ?? undefined,
  });
  return (
    <li className="flex flex-col gap-2 py-3" data-testid="saved-trip">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">{trip.name}</p>
        <p className="font-mono text-sm text-ink-2">
          {formatDay(trip.date, lang)} · {trip.startTime}
          {trip.distanceKm !== null ? ` · ${formatNumber(trip.distanceKm, lang, 1)} km` : ''}
        </p>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        <Badge tone={trip.briefing ? 'go' : 'neutral'}>
          {trip.briefing ? t('saved.has.briefing') : t('saved.missing.briefing')}
        </Badge>
        <Badge tone={trip.rescue ? 'go' : 'neutral'}>
          {trip.rescue ? t('saved.has.rescue') : t('saved.missing.rescue')}
        </Badge>
        {trip.tileArea ? (
          <Badge tone="accent">
            {t('saved.has.tiles', { size: formatBytes(trip.tileArea.bytes, lang) })}
          </Badge>
        ) : null}
        <span className="self-center text-muted">
          {t('saved.savedAt', { time: formatDateTime(trip.savedAt, lang) })}
        </span>
      </div>
      <div className="flex flex-wrap gap-2">
        <Link to={{ pathname: '/briefing', hash }} className={btnSecondary}>
          {t('saved.open')}
        </Link>
        {confirming ? (
          <>
            <button
              type="button"
              className={`${btnSecondary} border-nogo text-nogo-text`}
              onClick={() => remove.mutate(trip.id)}
            >
              {t('saved.confirmDelete', { name: trip.name })}
            </button>
            <button type="button" className={btnSecondary} onClick={() => setConfirming(false)}>
              {t('actions.cancel')}
            </button>
          </>
        ) : (
          <button type="button" className={btnSecondary} onClick={() => setConfirming(true)}>
            {t('saved.delete')}
          </button>
        )}
      </div>
    </li>
  );
}

export function SavedPage() {
  const { t } = useTranslation();
  const loc = useLocalized();
  const lang = useLanguage();
  const trips = useSavedTrips();
  const summits = useSavedSummits();
  const toggle = useToggleSummit();
  const importer = useImportTrips();
  const importId = useId();
  const [message, setMessage] = useState<string | null>(null);

  const onImport = async (file: File | undefined) => {
    if (!file) return;
    try {
      const count = await importer.mutateAsync(await file.text());
      setMessage(t('saved.imported', { count }));
    } catch {
      setMessage(t('saved.importInvalid'));
    }
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <div>
        <h1 className="text-2xl font-bold">{t('saved.title')}</h1>
        <p className="text-sm text-ink-2">{t('saved.subtitle')}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={btnPrimary}
          disabled={!trips.data || trips.data.length === 0}
          onClick={async () =>
            downloadJson(
              `zlapi-trips-${new Date().toISOString().slice(0, 10)}.json`,
              await exportTrips(),
            )
          }
        >
          {t('saved.export')}
        </button>
        <label htmlFor={importId} className={`${btnSecondary} cursor-pointer`}>
          {t('saved.import')}
        </label>
        <input
          id={importId}
          type="file"
          accept="application/json,.json"
          className="sr-only"
          data-testid="import-file"
          onChange={(e) => {
            void onImport(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {message ? (
        <p role="status" className="text-sm text-ink-2">
          {message}
        </p>
      ) : null}

      <Card title={t('saved.trips')} titleId="trips-title">
        {trips.isLoading ? <Loading /> : null}
        {trips.data?.length === 0 ? <p className="text-sm text-ink-2">{t('saved.empty')}</p> : null}
        {trips.data?.length ? (
          <ul className="divide-y divide-line">
            {trips.data.map((trip) => (
              <TripRow key={trip.id} trip={trip} />
            ))}
          </ul>
        ) : null}
      </Card>

      <Card title={t('saved.summits')} titleId="summits-title">
        {summits.data?.length === 0 ? (
          <p className="text-sm text-ink-2">{t('saved.noSummits')}</p>
        ) : null}
        {summits.data?.length ? (
          <ul className="divide-y divide-line">
            {summits.data.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <Link
                  to={`/summits/${s.id}`}
                  className="inline-flex min-h-touch items-center font-semibold text-accent underline"
                >
                  {loc(s.names)} · {formatNumber(s.altM, lang)} m
                </Link>
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => toggle.mutate({ summit: s, saved: true })}
                >
                  {t('saved.remove')}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </Card>
      <p className="text-xs text-muted">{t('saved.deviceOnly')}</p>
    </div>
  );
}
