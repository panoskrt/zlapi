import { useTranslation } from 'react-i18next';
import { Badge, type Tone } from '../../components/Badge';
import { Card } from '../../components/Card';
import { StatTile } from '../../components/StatTile';
import { SteepnessBar, SteepnessLegend } from '../../components/SteepnessBar';
import { useLanguage } from '../../lib/i18n';
import { formatDuration, formatNumber } from '../../lib/format';
import type { RouteAnalysis } from './api';

export function StatTiles({ route }: { route: RouteAnalysis }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <StatTile
        label={t('plan.stats.distance')}
        value={formatNumber(route.distanceKm, lang, 1)}
        unit="km"
      />
      <StatTile
        label={t('plan.stats.ascent')}
        value={`+${formatNumber(route.ascentM, lang, 0)}`}
        unit="m"
      />
      <StatTile
        label={t('plan.stats.maxAlt')}
        value={formatNumber(route.maxAltM, lang, 0)}
        unit="m"
      />
      <StatTile
        label={t('plan.stats.descent')}
        value={`−${formatNumber(route.descentM, lang, 0)}`}
        unit="m"
      />
    </dl>
  );
}

export function TimeCard({ route }: { route: RouteAnalysis }) {
  const { t } = useTranslation();
  const [lo, hi] = route.time.rangeMin;
  const rows: { key: string; min: number | null }[] = [
    { key: 'naismith', min: route.time.naismithMin },
    { key: 'tobler', min: route.time.toblerMin },
    { key: 'calibrated', min: route.time.calibratedMin },
  ];
  return (
    <Card title={t('plan.time.title')} titleId="time-title">
      <p className="font-mono text-2xl font-bold" data-testid="time-range">
        {lo !== undefined && hi !== undefined
          ? t('plan.time.range', { from: formatDuration(lo, t), to: formatDuration(hi, t) })
          : '–'}
      </p>
      <p className="text-sm text-muted">{t('plan.time.moving')}</p>
      <dl className="mt-3 divide-y divide-line text-sm">
        {rows.map((r) => (
          <div key={r.key} className="flex justify-between py-1.5">
            <dt className="text-ink-2">{t(`plan.time.model.${r.key}`)}</dt>
            <dd className="font-mono font-semibold">
              {r.min === null ? t('plan.time.notEnabled') : formatDuration(r.min, t)}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-xs text-muted">{t('plan.time.breaksNote')}</p>
    </Card>
  );
}

const GRADE_TONE: Record<string, Tone> = {
  T1: 'go',
  T2: 'go',
  T3: 'caution',
  T4: 'caution',
  T5: 'nogo',
  T6: 'nogo',
};

export function GradeCard({ route }: { route: RouteAnalysis }) {
  const { t, i18n } = useTranslation();
  return (
    <Card title={t('plan.grade.title')} titleId="grade-title">
      <div className="flex items-center gap-3">
        <Badge tone={GRADE_TONE[route.grade.code] ?? 'neutral'} className="text-base">
          <span data-testid="grade-code">{route.grade.code}</span>
        </Badge>
        <span className="text-sm font-semibold">{t(`plan.grade.code.${route.grade.code}`)}</span>
      </div>
      {route.grade.reasons.length > 0 ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2">
          {route.grade.reasons.map((r) => (
            <li key={r}>
              {i18n.exists(`plan.grade.reason.${r}`) ? t(`plan.grade.reason.${r}`) : r}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-xs text-muted">{t('plan.grade.provisional')}</p>
    </Card>
  );
}

export function SteepnessCard({ route }: { route: RouteAnalysis }) {
  const { t } = useTranslation();
  return (
    <Card title={t('plan.steepness.title')} titleId="steep-title">
      <SteepnessBar shares={route.steepness} />
    </Card>
  );
}

export function ExposedList({ route }: { route: RouteAnalysis }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  return (
    <Card title={t('plan.exposed.title')} titleId="exposed-title">
      {route.exposed.length === 0 ? (
        <p className="text-sm text-ink-2">{t('plan.exposed.none')}</p>
      ) : (
        <ul className="space-y-2" data-testid="exposed-list">
          {route.exposed.map((e) => (
            <li key={`${e.fromKm}-${e.toKm}`} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge tone={e.severity === 'high' ? 'nogo' : 'caution'}>
                {t(`plan.exposed.severity.${e.severity}`)}
              </Badge>
              <span className="font-mono">
                {t('plan.exposed.km', {
                  from: formatNumber(e.fromKm, lang, 1),
                  to: formatNumber(e.toKm, lang, 1),
                })}
              </span>
              <span className="text-ink-2">{t(`plan.exposed.reason.${e.reason}`)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export { SteepnessLegend };
