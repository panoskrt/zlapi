import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import type { Schemas } from '../../api/client';
import { addDays, formatDuration, formatNumber, todayInAthens } from '../../lib/format';
import { useLanguage } from '../../lib/i18n';
import { useTrip } from '../../state/trip';
import { ElevationChart } from '../../ui/ElevationChart';
import { Icon } from '../../ui/Icon';
import { Sources, SteepnessBar, Warnings } from '../../ui/domain';
import { ROUGH_ELEVATION, isRoughElevation, roughMark } from './api';
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Field,
  LinkButton,
  Stat,
  inputClass,
  type Tone,
} from '../../ui/primitives';

type RouteAnalysis = Schemas['RouteAnalysis'];

export const GRADE_TONE: Record<RouteAnalysis['grade']['code'], Tone> = {
  T1: 'go',
  T2: 'go',
  T3: 'caution',
  T4: 'caution',
  T5: 'nogo',
  T6: 'nogo',
};

interface Props {
  analysis: RouteAnalysis;
  name: string | null;
  summitId: string | null;
  showProfile: boolean;
  onHover: (km: number | null) => void;
  onClear: () => void;
}

export function RouteResults({
  analysis: a,
  name,
  summitId,
  showProfile,
  onHover,
  onClear,
}: Props) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const { date, startTime, setDate, setStartTime } = useTrip();
  const dateId = useId();
  const timeId = useId();
  const n = (v: number, d = 0) => formatNumber(v, lang, d);
  const [lo, hi] = a.time.rangeMin as [number, number];
  const rough = isRoughElevation(a);
  const r = roughMark(rough);

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
            {t('plan.result.eyebrow')}
          </p>
          <h1 className="mt-0.5 break-words text-2xl font-extrabold leading-tight tracking-tight">
            {name ?? t('plan.result.untitled')}
          </h1>
          <p className="mt-0.5 text-xs text-muted">
            {t('plan.result.points', {
              input: n(a.inputPoints),
              simplified: n(a.simplifiedPoints),
            })}
          </p>
        </div>
        <Button variant="ghost" size="sm" icon="close" onClick={onClear}>
          {t('plan.result.change')}
        </Button>
      </div>

      {rough ? <Warnings codes={[ROUGH_ELEVATION]} /> : null}

      <div className="grid grid-cols-2 gap-2.5">
        <Stat icon="ruler" label={t('plan.result.distance')} value={n(a.distanceKm, 1)} unit="km" />
        <Stat icon="up" label={t('plan.result.ascent')} value={r + n(a.ascentM)} unit="m" />
        <Stat icon="down" label={t('plan.result.descent')} value={r + n(a.descentM)} unit="m" />
        <Stat
          icon="peak"
          label={t('plan.result.maxAlt')}
          value={r + n(a.maxAltM)}
          unit="m"
          hint={t('plan.result.minAlt', { alt: n(a.minAltM) })}
        />
      </div>

      <Card>
        <CardTitle icon="clock">{t('plan.result.timeTitle')}</CardTitle>
        <p className="font-mono text-3xl font-semibold tracking-tight">
          {r}
          {formatDuration(lo, t)}
          {hi !== lo ? <span className="text-muted"> – </span> : null}
          {hi !== lo ? formatDuration(hi, t) : null}
        </p>
        <p className="mt-1 text-xs text-muted">{t('plan.result.movingTime')}</p>
        <dl className="mt-3 divide-y divide-line border-t border-line text-sm">
          <div className="flex justify-between py-2">
            <dt className="text-ink-2">Naismith</dt>
            <dd className="font-mono">{formatDuration(a.time.naismithMin, t)}</dd>
          </div>
          <div className="flex justify-between py-2">
            <dt className="text-ink-2">Tobler</dt>
            <dd className="font-mono">{formatDuration(a.time.toblerMin, t)}</dd>
          </div>
          {a.time.calibratedMin !== null ? (
            <div className="flex justify-between py-2">
              <dt className="text-ink-2">{t('plan.result.calibrated')}</dt>
              <dd className="font-mono">{formatDuration(a.time.calibratedMin, t)}</dd>
            </div>
          ) : null}
        </dl>
        <p className="mt-2 flex gap-1.5 text-xs text-muted">
          <Icon name="info" size={14} className="mt-0.5 shrink-0" />
          {t('plan.result.breaks')}
        </p>
      </Card>

      <Card>
        <CardTitle
          icon="mountain"
          action={
            <Badge tone={GRADE_TONE[a.grade.code]} icon={false}>
              {r}
              {t(`plan.grade.${a.grade.code}`)}
            </Badge>
          }
        >
          {t('plan.result.difficulty')}
        </CardTitle>
        {a.grade.reasons.length > 0 ? (
          <ul className="mb-4 space-y-1 text-sm text-ink-2">
            {a.grade.reasons.map((r) => (
              <li key={r} className="flex gap-2">
                <Icon name="check" size={16} className="mt-0.5 shrink-0 text-accent" />
                {t(`plan.reason.${r}`, { defaultValue: r })}
              </li>
            ))}
          </ul>
        ) : null}
        <p className="mb-2 text-xs font-semibold text-ink-2">{t('plan.result.steepness')}</p>
        <SteepnessBar shares={a.steepness} />
      </Card>

      <Card>
        <CardTitle icon="alert">{t('plan.result.exposedTitle')}</CardTitle>
        {a.exposed.length === 0 ? (
          <p className="text-sm text-muted">{t('plan.result.exposedNone')}</p>
        ) : (
          <ul className="space-y-2">
            {a.exposed.map((e) => (
              <li
                key={`${e.fromKm}-${e.toKm}`}
                className="flex items-center justify-between gap-3 rounded-control bg-bg px-3 py-2 text-sm"
              >
                <span>
                  <span className="font-mono">
                    {n(e.fromKm, 1)}–{n(e.toKm, 1)} km
                  </span>{' '}
                  <span className="text-ink-2">· {t(`plan.exposed.${e.reason}`)}</span>
                </span>
                <Badge tone={e.severity === 'high' ? 'nogo' : 'caution'} size="sm">
                  {t(`plan.severity.${e.severity}`)}
                </Badge>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted">{t('plan.result.exposedNote')}</p>
      </Card>

      {showProfile ? (
        <Card className="lg:hidden">
          <CardTitle icon="mountain">{t('plan.result.profile')}</CardTitle>
          <ElevationChart profile={a.profile} onHover={onHover} height={150} />
        </Card>
      ) : null}

      <Card className="border-accent/30 bg-accent-soft/50">
        <CardTitle icon="calendar">{t('plan.result.tripTitle')}</CardTitle>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t('plan.result.date')} htmlFor={dateId}>
            <input
              id={dateId}
              type="date"
              className={inputClass}
              value={date}
              min={todayInAthens()}
              max={addDays(todayInAthens(), 60)}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
          </Field>
          <Field label={t('plan.result.start')} htmlFor={timeId}>
            <input
              id={timeId}
              type="time"
              className={inputClass}
              value={startTime}
              step={300}
              onChange={(e) => e.target.value && setStartTime(e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <LinkButton to="/briefing" variant="primary" icon="file" block>
            {t('plan.result.briefing')}
          </LinkButton>
          <LinkButton
            to={summitId ? `/summits/${summitId}?date=${date}` : '/summits'}
            icon="sun"
            block
          >
            {t('plan.result.window')}
          </LinkButton>
        </div>
      </Card>

      <Warnings codes={a.meta.warnings.filter((w) => w !== ROUGH_ELEVATION)} />
      <Sources meta={a.meta} />
    </div>
  );
}
