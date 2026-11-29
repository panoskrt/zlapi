import { useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../../lib/format';
import { useLanguage, useLocalized } from '../../lib/i18n';
import type { LonLat } from '../../lib/geo/polyline';
import { Icon } from '../../ui/Icon';
import { Button, Card, Eyebrow, cx } from '../../ui/primitives';
import { SAMPLE_ROUTES, type SampleRoute } from './samples';

interface Props {
  busy: boolean;
  drawing: boolean;
  picks: LonLat[];
  onFile: (file: File) => void;
  onSample: (sample: SampleRoute) => void;
  onStartDrawing: () => void;
  onCancelDrawing: () => void;
  onAnalysePicks: () => void;
  onResetPicks: () => void;
}

/** First step of the journey: get a route in, three ways. */
export function RouteStart({
  busy,
  drawing,
  picks,
  onFile,
  onSample,
  onStartDrawing,
  onCancelDrawing,
  onAnalysePicks,
  onResetPicks,
}: Props) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer.files[0];
    if (file) onFile(file);
  };

  if (drawing) {
    const [a, b] = picks;
    const fmt = (p: LonLat | undefined) =>
      p ? `${formatNumber(p[1], lang, 4)}, ${formatNumber(p[0], lang, 4)}` : t('plan.draw.tapMap');
    return (
      <Card>
        <Eyebrow>{t('plan.draw.eyebrow')}</Eyebrow>
        <h2 className="mt-1 text-lg font-bold">{t('plan.draw.title')}</h2>
        <p className="mt-1 text-sm text-ink-2">{t('plan.draw.body')}</p>
        <ol className="mt-4 space-y-2">
          {[a, b].map((p, i) => (
            <li
              key={i}
              className={cx(
                'flex items-center gap-3 rounded-control border px-3 py-2.5',
                p ? 'border-accent/40 bg-accent-soft' : 'border-dashed border-line-strong',
              )}
            >
              <span
                className={cx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-pill text-xs font-bold text-white',
                  i === 0 ? 'bg-accent' : 'bg-ink',
                )}
              >
                {i === 0 ? 'A' : 'B'}
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-ink-2">
                  {i === 0 ? t('plan.draw.from') : t('plan.draw.to')}
                </span>
                <span
                  className={cx('block truncate font-mono text-sm', p ? 'text-ink' : 'text-muted')}
                >
                  {fmt(p)}
                </span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-3 flex gap-2 text-xs text-muted">
          <Icon name="info" size={14} className="mt-0.5 shrink-0" />
          {t('plan.draw.orsNote')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button
            variant="primary"
            icon="route"
            disabled={picks.length < 2}
            busy={busy}
            onClick={onAnalysePicks}
          >
            {t('plan.draw.analyse')}
          </Button>
          {picks.length > 0 ? (
            <Button variant="ghost" onClick={onResetPicks}>
              {t('plan.draw.reset')}
            </Button>
          ) : null}
          <Button variant="ghost" onClick={onCancelDrawing}>
            {t('actions.cancel')}
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div>
        <Eyebrow>{t('plan.start.eyebrow')}</Eyebrow>
        <h1 className="mt-1 text-[28px] font-extrabold leading-tight tracking-tight">
          {t('plan.start.title')}
        </h1>
        <p className="mt-1.5 text-sm text-ink-2">{t('plan.start.body')}</p>
      </div>

      {/* Drag-and-drop is a shortcut; the "Choose a file" button below is the keyboard path. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        role="group"
        aria-label={t('plan.start.dropTitle')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={cx(
          'rounded-panel border-2 border-dashed p-5 text-center transition-colors',
          over ? 'border-accent bg-accent-soft' : 'border-line-strong bg-surface',
        )}
      >
        <span className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-pill bg-accent-soft text-accent">
          <Icon name="upload" size={24} />
        </span>
        <p className="font-bold">{t('plan.start.dropTitle')}</p>
        <p className="mt-0.5 text-xs text-muted">{t('plan.start.dropFormats')}</p>
        <input
          ref={input}
          type="file"
          accept=".gpx,.kml,.geojson,.json,application/gpx+xml,application/vnd.google-earth.kml+xml,application/geo+json"
          className="sr-only"
          aria-label={t('plan.start.choose')}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onFile(file);
            e.target.value = '';
          }}
        />
        <Button
          variant="primary"
          icon="file"
          className="mt-3"
          busy={busy}
          onClick={() => input.current?.click()}
        >
          {t('plan.start.choose')}
        </Button>
      </div>

      <button
        type="button"
        onClick={onStartDrawing}
        className="flex w-full items-center gap-3 rounded-panel border border-line bg-surface p-4 text-left transition-colors hover:border-accent"
      >
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-pill bg-bg text-accent">
          <Icon name="pin" size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t('plan.start.drawTitle')}</span>
          <span className="block text-xs text-muted">{t('plan.start.drawBody')}</span>
        </span>
        <Icon name="right" className="text-muted" />
      </button>

      <section aria-labelledby="samples-title">
        <h2
          id="samples-title"
          className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-muted"
        >
          {t('plan.start.samples')}
        </h2>
        <ul className="space-y-2">
          {SAMPLE_ROUTES.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={busy}
                onClick={() => onSample(s)}
                className="group flex w-full items-center gap-3 rounded-card border border-line bg-surface p-3 text-left transition-colors hover:border-accent disabled:opacity-60"
              >
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-accent-soft text-accent">
                  <Icon name="mountain" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{loc(s.name)}</span>
                  <span className="block text-xs text-muted">{loc(s.blurb)}</span>
                </span>
                <span className="text-xs font-semibold text-accent opacity-0 transition-opacity group-hover:opacity-100">
                  {t('plan.start.try')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <p className="flex gap-2 text-xs text-muted">
        <Icon name="info" size={14} className="mt-0.5 shrink-0" />
        {t('plan.start.privacy')}
      </p>
    </div>
  );
}
