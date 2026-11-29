import { useTranslation } from 'react-i18next';
import { Badge, RiskBadge, type Tone } from '../../components/Badge';
import { Card } from '../../components/Card';
import type { CellFeature, CellRisk } from '../../components/MapView';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { formatNumber } from '../../lib/format';
import type { HerdSafety, SpeciesAtCell } from './api';

const HERD_TONE: Record<'low' | 'moderate' | 'high', Tone> = {
  low: 'go',
  moderate: 'caution',
  high: 'nogo',
};

export function HerdCard({ herd }: { herd: HerdSafety }) {
  const { t } = useTranslation();
  const loc = useLocalized();
  const zone = herd.herdZone;
  return (
    <Card title={t('safety.herd.title')} titleId="herd-title">
      <div className="flex flex-wrap items-center gap-2" data-testid="herd-risk">
        {zone ? (
          <>
            <Badge tone={HERD_TONE[zone.risk]}>{t(`safety.herd.risk.${zone.risk}`)}</Badge>
            <span className="text-sm text-ink-2">
              {zone.active ? t('safety.herd.active') : t('safety.herd.inactive')} ·{' '}
              {t('safety.herd.season', {
                from: t(`months.${zone.season.fromMonth}`),
                to: t(`months.${zone.season.toMonth}`),
              })}{' '}
              · {t(`safety.herd.confidence.${zone.confidence}`)}
            </span>
          </>
        ) : (
          <Badge tone="neutral">{t('safety.herd.none')}</Badge>
        )}
      </div>
      {herd.guidance.length > 0 ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          {herd.guidance.slice(0, 3).map((g) => (
            <li key={g.en}>{loc(g)}</li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}

export function SpeciesList({ wildlife }: { wildlife: SpeciesAtCell }) {
  const { t } = useTranslation();
  const loc = useLocalized();
  const lang = useLanguage();
  return (
    <Card title={t('safety.species.title')} titleId="species-title">
      {wildlife.species.length === 0 ? (
        <p className="text-sm text-ink-2">{t('safety.species.none')}</p>
      ) : (
        <ul className="divide-y divide-line" data-testid="species-list">
          {wildlife.species.map((s) => (
            <li key={s.id} className="py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{loc(s.names)}</p>
                  <p className="text-sm italic text-ink-2">{s.scientificName}</p>
                </div>
                <RiskBadge risk={s.risk} />
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div
                  className="h-2 flex-1 overflow-hidden rounded-pill bg-line"
                  role="meter"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(s.presenceScore * 100)}
                  aria-label={t('safety.species.presenceLabel', { name: loc(s.names) })}
                >
                  <div
                    className="h-full rounded-pill bg-accent"
                    style={{ width: `${Math.round(s.presenceScore * 100)}%` }}
                  />
                </div>
                <span className="text-sm font-semibold">{t(`presence.${s.presence}`)}</span>
              </div>
              {s.guidance.length > 0 ? (
                <ul className="mt-2 list-disc space-y-0.5 pl-5 text-sm">
                  {s.guidance.map((g) => (
                    <li key={g.en}>{loc(g)}</li>
                  ))}
                </ul>
              ) : null}
              <p className="mt-2 text-xs text-ink-2">
                <span className="font-semibold">{t('safety.species.protection')}:</span>{' '}
                {s.protection.length > 0
                  ? s.protection.join(' · ')
                  : t('safety.species.noProtection')}
                {s.gbifRecordsInCell !== null ? (
                  <>
                    {' '}
                    ·{' '}
                    {t('safety.species.gbif', {
                      count: s.gbifRecordsInCell,
                      n: formatNumber(s.gbifRecordsInCell, lang),
                    })}
                  </>
                ) : null}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function GeneralizationNote({ sizeKm }: { sizeKm: number }) {
  const { t } = useTranslation();
  return (
    <p
      className="rounded-card border border-line bg-accent-soft p-3 text-sm text-ink-2"
      data-testid="generalization-note"
    >
      <span aria-hidden="true">▦ </span>
      {t('safety.generalization', { size: sizeKm })}
    </p>
  );
}

const SPECIES_RISK_ORDER = ['high', 'high_if_close', 'moderate', 'rockfall', 'low'] as const;

function wildlifeCellRisk(w: SpeciesAtCell): CellRisk {
  const top = SPECIES_RISK_ORDER.find((r) => w.species.some((s) => s.risk === r));
  if (top === 'high' || top === 'high_if_close') return 'high';
  if (top === 'moderate' || top === 'rockfall') return 'moderate';
  if (top === 'low') return 'low';
  return 'none';
}

function herdCellRisk(h: HerdSafety): CellRisk {
  const r = h.herdZone?.active ? h.herdZone.risk : null;
  return r === 'low' || r === 'moderate' || r === 'high' ? r : 'none';
}

/** Map cells for the wildlife and herd layers; only generalized cell geometry is ever drawn (D-10). */
export function toCells(wildlife: SpeciesAtCell[], herds: HerdSafety[]): CellFeature[] {
  return [
    ...wildlife.map((w) => ({
      id: `w-${w.cell.id}`,
      rings: w.cell.polygon.coordinates,
      risk: wildlifeCellRisk(w),
      group: 'wildlife' as const,
    })),
    ...herds.map((h) => ({
      id: `h-${h.cell.id}`,
      rings: h.cell.polygon.coordinates,
      risk: herdCellRisk(h),
      group: 'herd' as const,
    })),
  ];
}
