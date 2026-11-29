import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Badge, RiskBadge, verdictSymbol, verdictTone, type Tone } from '../../components/Badge';
import { Disclaimer } from '../../components/Disclaimer';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { formatDuration, formatNumber, formatTime } from '../../lib/format';
import type { Briefing } from './api';

const BANNER: Record<Tone, string> = {
  go: 'border-go bg-go-soft text-go-text',
  caution: 'border-caution bg-caution-soft text-caution-text',
  nogo: 'border-nogo bg-nogo-soft text-nogo-text',
  neutral: 'border-line-strong bg-surface text-ink',
  accent: 'border-accent bg-accent-soft text-accent',
};

export function VerdictBanner({ briefing }: { briefing: Briefing }) {
  const { t, i18n } = useTranslation();
  const v = briefing.verdict;
  const headline = briefing.window?.headline;
  return (
    <section
      className={`rounded-panel border-2 p-4 ${BANNER[verdictTone(v)]}`}
      aria-labelledby="verdict-title"
      data-testid="verdict-banner"
    >
      <h2 id="verdict-title" className="flex items-center gap-2 text-xl font-extrabold">
        <span aria-hidden="true">{verdictSymbol(v)}</span>
        {t(`briefing.verdict.${v}`)}
      </h2>
      {headline && i18n.exists(`headline.${headline}`) ? (
        <p className="mt-1 text-sm">{t(`headline.${headline}`)}</p>
      ) : null}
      <div className="mt-2">
        <Disclaimer />
      </div>
    </section>
  );
}

function StageCard({
  title,
  children,
  link,
}: {
  title: string;
  children: ReactNode;
  link?: { to: string; label: string };
}) {
  return (
    <article className="flex flex-col gap-2 rounded-card border border-line bg-surface p-4">
      <h3 className="text-sm font-bold uppercase tracking-wide text-accent">{title}</h3>
      <div className="flex-1 text-sm">{children}</div>
      {link ? (
        <Link
          to={link.to}
          className="no-print inline-flex min-h-touch items-center text-sm font-semibold text-accent underline"
        >
          {link.label}
        </Link>
      ) : null}
    </article>
  );
}

function SectionNote({
  state,
  section,
}: {
  state: 'ok' | 'degraded' | 'unavailable';
  section: string;
}) {
  const { t } = useTranslation();
  if (state === 'ok') return null;
  return (
    <p className="rounded-control border border-caution bg-caution-soft px-2 py-1 text-xs text-caution-text">
      {t(`warnings.section.degraded.${section}`)}
    </p>
  );
}

export function StageCards({
  briefing,
  planLink,
  safetyLink,
}: {
  briefing: Briefing;
  planLink: string;
  safetyLink: string;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const { route, window: w, fire, rescue, sections } = briefing;
  const [lo, hi] = route.time.rangeMin;

  const species = briefing.wildlife.flatMap((c) => c.species);
  const topSpecies = [...new Map(species.map((s) => [s.id, s])).values()].slice(0, 3);
  const herdRisks = briefing.safety.map((h) => h.herdZone).filter((z) => z?.active);
  const herdOrder = ['high', 'moderate', 'low'] as const;
  const topHerd = herdOrder.find((r) => herdRisks.some((z) => z?.risk === r));
  const refuge = rescue?.nearest.find((n) => n.kind === 'refuge');
  const roadhead = rescue?.nearest.find((n) => n.kind === 'roadhead');

  return (
    <div className="print-grid grid gap-3 sm:grid-cols-2" data-testid="stage-cards">
      <StageCard
        title={t('briefing.stage.plan')}
        link={{ to: planLink, label: t('briefing.openPlan') }}
      >
        <ul className="space-y-1">
          <li>
            <span className="font-mono font-semibold">
              {formatNumber(route.distanceKm, lang, 1)} km
            </span>{' '}
            · <span className="font-mono">+{formatNumber(route.ascentM, lang)} m</span> ·{' '}
            <span className="font-mono">{formatNumber(route.maxAltM, lang)} m</span>{' '}
            {t('briefing.max')}
          </li>
          <li>
            {lo !== undefined && hi !== undefined
              ? t('plan.time.range', { from: formatDuration(lo, t), to: formatDuration(hi, t) })
              : null}{' '}
            <span className="text-muted">({t('briefing.movingTime')})</span>
          </li>
          <li>
            <Badge tone="neutral">{route.grade.code}</Badge>{' '}
            {t(`plan.grade.code.${route.grade.code}`)}
          </li>
          {route.exposed.length > 0 ? (
            <li>{t('briefing.exposedCount', { count: route.exposed.length })}</li>
          ) : null}
        </ul>
      </StageCard>

      <StageCard
        title={t('briefing.stage.decide')}
        link={
          w
            ? { to: `/summits/${w.summit.id}?date=${w.date}`, label: t('briefing.openSummit') }
            : undefined
        }
      >
        <SectionNote state={sections.window} section="window" />
        {w ? (
          <div className="space-y-1">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{loc(w.summit.names)}</span>
              {w.kind === 'climatology' ? (
                <span>{t('summit.seasonalOutlook')}</span>
              ) : (
                <>
                  <Badge tone={verdictTone(w.verdict)}>{t(`verdict.${w.verdict}`)}</Badge>
                  {w.score !== null ? (
                    <span className="font-mono">{t('summit.scoreLabel', { score: w.score })}</span>
                  ) : null}
                </>
              )}
            </p>
            {w.bestWindow ? (
              <p>
                {t('summit.hourly.best')}:{' '}
                <span className="font-mono">
                  {formatTime(w.bestWindow.start, lang)}–{formatTime(w.bestWindow.end, lang)}
                </span>
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-ink-2">{t('briefing.windowUnavailable')}</p>
        )}
        <SectionNote state={sections.fire} section="fire" />
        <p className="mt-1">
          {t('briefing.fire')}:{' '}
          <span className="font-semibold">
            {fire && fire.level !== 'unavailable'
              ? t(`fire.level.${fire.level}`)
              : t('fire.level.unavailable')}
          </span>
          {fire?.fwi !== null && fire?.fwi !== undefined ? (
            <span className="font-mono text-ink-2"> · FWI {formatNumber(fire.fwi, lang, 1)}</span>
          ) : null}
        </p>
        <div className="mt-2">
          <Disclaimer />
        </div>
      </StageCard>

      <StageCard
        title={t('briefing.stage.safe')}
        link={{ to: safetyLink, label: t('briefing.openSafety') }}
      >
        <SectionNote state={sections.wildlife} section="wildlife" />
        {topSpecies.length > 0 ? (
          <ul className="space-y-1">
            {topSpecies.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <span>{loc(s.names)}</span>
                <RiskBadge risk={s.risk} />
                <span className="text-xs text-ink-2">{t(`presence.${s.presence}`)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-ink-2">{t('safety.species.none')}</p>
        )}
        <SectionNote state={sections.safety} section="safety" />
        <p className="mt-1">
          {t('briefing.herds')}:{' '}
          <span className="font-semibold">
            {topHerd ? t(`safety.herd.risk.${topHerd}`) : t('safety.herd.none')}
          </span>
        </p>
        <p className="mt-1 text-xs text-muted">
          {t('safety.generalization', { size: briefing.wildlife[0]?.cell.sizeKm ?? 5 })}
        </p>
      </StageCard>

      <StageCard
        title={t('briefing.stage.help')}
        link={{ to: '/help', label: t('briefing.openHelp') }}
      >
        <SectionNote state={sections.rescue} section="rescue" />
        {rescue ? (
          <ul className="space-y-1">
            {refuge ? (
              <li>
                {t('help.nearest.kind.refuge')}: {loc(refuge.names)} ·{' '}
                <span className="font-mono">{formatNumber(refuge.distanceKm, lang, 1)} km</span>
              </li>
            ) : null}
            {roadhead ? (
              <li>
                {t('help.nearest.kind.roadhead')}: {loc(roadhead.names)} ·{' '}
                <span className="font-mono">~{formatDuration(roadhead.estMinutes, t)}</span>
              </li>
            ) : null}
            <li>
              {t('help.rescue.ground')}:{' '}
              <span className="font-mono">
                {rescue.rescueEstimate.groundHours.map((h) => formatNumber(h, lang, 1)).join('–')}{' '}
                {t('units.h')}
              </span>{' '}
              · {t(`help.rescue.helicopter.${rescue.rescueEstimate.helicopter}`)}
            </li>
            <li className="font-mono text-xs">{rescue.position.formats.egsa87.text}</li>
          </ul>
        ) : (
          <p className="text-ink-2">{t('briefing.rescueUnavailable')}</p>
        )}
        <p className="mt-1 font-semibold text-emergency">{t('briefing.emergency')}</p>
        <div className="mt-2">
          <Disclaimer />
        </div>
      </StageCard>
    </div>
  );
}

export function ScheduleTimeline({ briefing }: { briefing: Briefing }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  return (
    <section
      aria-labelledby="schedule-title"
      className="rounded-card border border-line bg-surface p-4"
    >
      <h2 id="schedule-title" className="mb-3 text-base font-semibold">
        {t('briefing.schedule.title')}
      </h2>
      <ol className="relative space-y-3 border-l-2 border-line pl-4" data-testid="schedule">
        {briefing.schedule.map((item) => {
          const turnaround = item.code === 'turnaround';
          return (
            <li key={`${item.code}-${item.time}`} className="relative" data-code={item.code}>
              <span
                aria-hidden="true"
                className={`absolute -left-[23px] top-1 h-3 w-3 rounded-pill border-2 border-surface ${turnaround ? 'bg-nogo' : 'bg-accent'}`}
              />
              <span className="font-mono font-semibold">{formatTime(item.time, lang)}</span>{' '}
              <span className={turnaround ? 'font-bold text-nogo-text' : ''}>
                {t(`briefing.schedule.${item.code}`)}
              </span>
              {item.km !== null ? (
                <span className="ml-1 font-mono text-xs text-ink-2">
                  · {formatNumber(item.km, lang, 1)} km
                </span>
              ) : null}
              {turnaround ? (
                <p className="text-xs text-ink-2">{t('briefing.schedule.turnaroundNote')}</p>
              ) : null}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
