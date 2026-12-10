import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatBytes } from '../../lib/format';
import { useLanguage } from '../../lib/i18n';
import { listTrips, type TileArea } from '../../lib/offline/store';
import {
  downloadArea,
  planArea,
  releaseKeys,
  type BBox,
  type TilePlan,
} from '../../lib/offline/tiles';
import { Button, Card, CardTitle, Notice, Spinner } from '../../ui/primitives';

type Step =
  | { kind: 'planning' }
  | { kind: 'confirm'; plan: TilePlan; freeBytes: number | null }
  | { kind: 'downloading'; plan: TilePlan; done: number; total: number }
  | { kind: 'failed' };

async function freeSpace(): Promise<number | null> {
  try {
    const e = await navigator.storage.estimate();
    return e.quota !== undefined ? e.quota - (e.usage ?? 0) : null;
  } catch {
    return null;
  }
}

/** Keys of maps saved with other trips: never deleted when a download is cancelled. */
async function keysInUse(): Promise<Set<string>> {
  return new Set((await listTrips()).flatMap((t) => t.tileArea?.keys ?? []));
}

/**
 * Asks before downloading the map of the trip area: shows the exact size and the free space, then
 * downloads with progress. `onSave` receives the saved area, or null to save without the map.
 */
export function SaveOfflinePanel({
  bbox,
  onSave,
  onCancel,
}: {
  bbox: BBox;
  onSave: (area: TileArea | null) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const [step, setStep] = useState<Step>({ kind: 'planning' });
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const run = { alive: true };
    void (async () => {
      try {
        const [plan, freeBytes] = await Promise.all([planArea(bbox), freeSpace()]);
        if (run.alive) setStep({ kind: 'confirm', plan, freeBytes });
      } catch {
        if (run.alive) setStep({ kind: 'failed' });
      }
    })();
    return () => {
      run.alive = false;
      abort.current?.abort();
    };
  }, [bbox]);

  const download = async (plan: TilePlan) => {
    const controller = new AbortController();
    abort.current = controller;
    setStep({ kind: 'downloading', plan, done: 0, total: plan.ranges.length + plan.glyphs.length });
    try {
      await navigator.storage.persist(); // the browser may ask the user; best effort
    } catch {
      // unsupported
    }
    try {
      const { keys, bytes } = await downloadArea(
        plan,
        (done, total) => setStep({ kind: 'downloading', plan, done, total }),
        controller.signal,
      );
      onSave({ bbox, bytes, savedAt: new Date().toISOString(), keys });
    } catch {
      // Cancelled or failed: remove what this download added, keep other trips' maps.
      const all = [...plan.ranges.map((r) => r.key), ...plan.glyphs];
      await releaseKeys(all, await keysInUse());
      if (!controller.signal.aborted) setStep({ kind: 'failed' });
    }
  };

  const cancel = () => {
    abort.current?.abort();
    onCancel();
  };

  return (
    <Card className="no-print" aria-live="polite">
      <CardTitle icon="download">{t('briefing.offlineMap.title')}</CardTitle>
      {step.kind === 'planning' ? (
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          <Spinner size={16} />
          {t('briefing.offlineMap.planning')}
        </p>
      ) : step.kind === 'confirm' ? (
        <ConfirmStep
          plan={step.plan}
          freeBytes={step.freeBytes}
          onDownload={() => void download(step.plan)}
          onWithoutMap={() => onSave(null)}
          onCancel={cancel}
        />
      ) : step.kind === 'downloading' ? (
        <div className="space-y-3">
          <p className="text-sm">
            {t('briefing.offlineMap.downloading', {
              percent: Math.floor((step.done / Math.max(step.total, 1)) * 100),
              size: formatBytes(step.plan.bytes, lang),
            })}
          </p>
          <progress
            className="h-2 w-full accent-accent"
            max={step.total}
            value={step.done}
            aria-label={t('briefing.offlineMap.title')}
          />
          <Button onClick={cancel}>{t('briefing.offlineMap.cancel')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <Notice tone="caution" icon="alert">
            {t('briefing.offlineMap.failed')}
          </Notice>
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => onSave(null)}>
              {t('briefing.offlineMap.withoutMap')}
            </Button>
            <Button onClick={cancel}>{t('briefing.offlineMap.cancel')}</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function ConfirmStep({
  plan,
  freeBytes,
  onDownload,
  onWithoutMap,
  onCancel,
}: {
  plan: TilePlan;
  freeBytes: number | null;
  onDownload: () => void;
  onWithoutMap: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const tooBig = freeBytes !== null && plan.bytes > freeBytes;
  return (
    <div className="space-y-3">
      <p className="text-sm">
        {t('briefing.offlineMap.ask', { size: formatBytes(plan.bytes, lang) })}{' '}
        {freeBytes !== null
          ? t('briefing.offlineMap.free', { free: formatBytes(freeBytes, lang) })
          : null}
      </p>
      <p className="text-xs text-muted">{t('briefing.offlineMap.note')}</p>
      {tooBig ? (
        <Notice tone="nogo" icon="alert">
          {t('briefing.offlineMap.noSpace')}
        </Notice>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" icon="download" onClick={onDownload} disabled={tooBig}>
          {t('briefing.offlineMap.download', { size: formatBytes(plan.bytes, lang) })}
        </Button>
        <Button onClick={onWithoutMap}>{t('briefing.offlineMap.withoutMap')}</Button>
        <Button variant="ghost" onClick={onCancel}>
          {t('briefing.offlineMap.cancel')}
        </Button>
      </div>
    </div>
  );
}
