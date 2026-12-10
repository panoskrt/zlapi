import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { formatBytes, formatDateTime, formatDay, formatNumber } from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { exportTrips, type SavedTrip } from '../../lib/offline/store';
import { useTrip } from '../../state/trip';
import { briefingKey } from '../briefing/api';
import { Icon } from '../../ui/Icon';
import { LoadingBlock } from '../../ui/domain';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  LinkButton,
  Notice,
  PageHeader,
} from '../../ui/primitives';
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

function TripCard({ trip }: { trip: SavedTrip }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const navigate = useNavigate();
  const remove = useDeleteTrip();
  const setRoute = useTrip((s) => s.setRoute);
  const setDate = useTrip((s) => s.setDate);
  const setStart = useTrip((s) => s.setStartTime);
  const setSummit = useTrip((s) => s.setSummit);
  const [confirming, setConfirming] = useState(false);
  const client = useQueryClient();

  const open = () => {
    // The briefing saved with the trip answers at once and offline; online it is refreshed in the background.
    if (trip.briefing) {
      client.setQueryData(
        briefingKey({
          polyline: trip.polyline,
          date: trip.date,
          startTime: trip.startTime,
          summitId: trip.summitId,
        }),
        trip.briefing,
        { updatedAt: Date.parse(trip.savedAt) },
      );
    }
    setRoute(trip.polyline, trip.name);
    setDate(trip.date);
    setStart(trip.startTime);
    setSummit(trip.summitId);
    void navigate('/briefing');
  };

  return (
    <li data-testid="saved-trip">
      <Card as="article">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate font-bold">{trip.name}</h3>
            <p className="font-mono text-xs text-ink-2">
              {formatDay(trip.date, lang)} · {trip.startTime}
              {trip.distanceKm !== null ? ` · ${formatNumber(trip.distanceKm, lang, 1)} km` : ''}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {t('saved.savedAt', { time: formatDateTime(trip.savedAt, lang) })}
            </p>
          </div>
          <div className="flex gap-2">
            <Button size="sm" variant="primary" icon="file" onClick={open}>
              {t('saved.open')}
            </Button>
            {confirming ? (
              <Button
                size="sm"
                variant="danger"
                icon="trash"
                onClick={() => remove.mutate(trip.id)}
                aria-label={t('saved.confirmDelete', { name: trip.name })}
              >
                {t('saved.delete')}
              </Button>
            ) : (
              <Button size="sm" variant="ghost" icon="trash" onClick={() => setConfirming(true)}>
                {t('saved.remove')}
              </Button>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge
            tone={trip.briefing ? 'go' : 'neutral'}
            size="sm"
            icon={trip.briefing ? 'check' : false}
          >
            {trip.briefing ? t('saved.has.briefing') : t('saved.missing.briefing')}
          </Badge>
          <Badge
            tone={trip.rescue ? 'go' : 'neutral'}
            size="sm"
            icon={trip.rescue ? 'check' : false}
          >
            {trip.rescue ? t('saved.has.rescue') : t('saved.missing.rescue')}
          </Badge>
          {trip.tileArea ? (
            <Badge tone="accent" size="sm" icon="layers">
              {t('saved.has.tiles', { size: formatBytes(trip.tileArea.bytes, lang) })}
            </Badge>
          ) : null}
        </div>
      </Card>
    </li>
  );
}

/** Saved trips and summits (§9 /saved). Device-only (D-05). */
export function SavedPage() {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const trips = useSavedTrips();
  const summits = useSavedSummits();
  const importTrips = useImportTrips();
  const toggle = useToggleSummit();
  const file = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ tone: 'go' | 'nogo'; text: string } | null>(null);

  const onImport = async (f: File) => {
    try {
      const n = await importTrips.mutateAsync(await f.text());
      setMessage({ tone: 'go', text: t('saved.imported', { count: n }) });
    } catch {
      setMessage({ tone: 'nogo', text: t('saved.importInvalid') });
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <PageHeader
        eyebrow={t('shell.saved')}
        title={t('saved.title')}
        actions={
          <>
            <Button
              icon="download"
              onClick={() =>
                void exportTrips().then((d) =>
                  downloadJson(`zlapi-trips-${new Date().toISOString().slice(0, 10)}.json`, d),
                )
              }
            >
              {t('saved.export')}
            </Button>
            <Button icon="upload" onClick={() => file.current?.click()}>
              {t('saved.import')}
            </Button>
            <input
              ref={file}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              aria-label={t('saved.import')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void onImport(f);
                e.target.value = '';
              }}
            />
          </>
        }
      >
        {t('saved.subtitle')}
      </PageHeader>

      {message ? (
        <Notice live tone={message.tone} icon={message.tone === 'go' ? 'check' : 'alert'}>
          {message.text}
        </Notice>
      ) : null}

      <section aria-labelledby="trips-title" className="space-y-3">
        <h2 id="trips-title" className="text-[15px] font-bold">
          {t('saved.trips')}
        </h2>
        {trips.isPending ? (
          <LoadingBlock />
        ) : (trips.data ?? []).length === 0 ? (
          <EmptyState
            icon="bookmark"
            title={t('saved.trips')}
            action={
              <LinkButton to="/plan" variant="primary" icon="route">
                {t('briefing.empty.action')}
              </LinkButton>
            }
          >
            {t('saved.empty')}
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {trips.data?.map((trip) => (
              <TripCard key={trip.id} trip={trip} />
            ))}
          </ul>
        )}
      </section>

      <Card>
        <CardTitle icon="peak">{t('saved.summits')}</CardTitle>
        {(summits.data ?? []).length === 0 ? (
          <p className="text-sm text-muted">{t('saved.noSummits')}</p>
        ) : (
          <ul className="divide-y divide-line">
            {summits.data?.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                <Link to={`/summits/${s.id}`} className="font-semibold text-accent hover:underline">
                  {loc(s.names)}{' '}
                  <span className="font-mono text-xs text-muted">
                    {formatNumber(s.altM, lang)} m
                  </span>
                </Link>
                <Button
                  size="sm"
                  variant="ghost"
                  icon="close"
                  onClick={() => toggle.mutate({ summit: s, saved: true })}
                >
                  {t('saved.remove')}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <p className="flex gap-2 text-xs text-muted">
        <Icon name="info" size={14} className="mt-0.5 shrink-0" />
        {t('saved.deviceOnly')}
      </p>
    </div>
  );
}
