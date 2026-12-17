import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { formatDuration, formatNumber } from '../../lib/format';
import { compassPoint } from '../../lib/geo/coords';
import { useLanguage, useLocalized } from '../../lib/i18n';
import { useTrip } from '../../state/trip';
import { Icon } from '../../ui/Icon';
import { ErrorState, LoadingBlock, Sources, Warnings } from '../../ui/domain';
import { Badge, Button, Card, CardTitle, cx } from '../../ui/primitives';
import { isRoughElevation, roughMark, routeKey } from '../plan/api';
import { GRADE_TONE } from '../plan/RouteResults';
import { useSuggestedRoutes, type SuggestedRoute, type SummitRef } from './api';

function RouteOption({
  route,
  summit,
  selected,
  onSelect,
}: {
  route: SuggestedRoute;
  summit: SummitRef;
  selected: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const loc = useLocalized();
  const client = useQueryClient();
  const navigate = useNavigate();
  const trip = useTrip();
  const a = route.analysis;
  const [lo, hi] = a.time.rangeMin as [number, number];
  const r = roughMark(isRoughElevation(a));
  const start = loc(route.start.names);

  const openInPlan = () => {
    // Seed the analysis cache so Plan shows the route at once, without analysing it again.
    client.setQueryData(routeKey(a.polyline), a);
    trip.setRoute(a.polyline, t('decide.routes.name', { start, summit: loc(summit.names) }));
    trip.setSummit(summit.id);
    void navigate('/plan');
  };

  return (
    <li
      className={cx(
        'rounded-card border p-3 transition-colors',
        selected ? 'border-accent bg-accent-soft' : 'border-line bg-surface',
      )}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-pressed={selected}
        className="flex min-h-[44px] w-full items-start gap-3 text-left"
      >
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-bg text-ink">
          <Icon name={route.start.source === 'settlement' ? 'hut' : 'road'} size={18} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold">{t('decide.routes.from', { start })}</span>
          <span className="block text-xs text-muted">
            {t(`decide.routes.source.${route.start.source}`)}
            {route.start.altM !== null ? ` · ${formatNumber(route.start.altM, lang)} m` : ''}
            {' · '}
            {t('decide.routes.side', {
              side: t(`compass.${compassPoint(route.approachBearingDeg)}`),
            })}
          </span>
        </span>
        <Badge tone={GRADE_TONE[a.grade.code]} icon={false} size="sm">
          {r}
          {a.grade.code}
        </Badge>
      </button>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
        <div>
          <dt className="text-muted">{t('plan.result.distance')}</dt>
          <dd className="font-mono font-semibold">
            {formatNumber(a.distanceKm, lang, 1)}
            <span className="ml-0.5 text-muted">km</span>
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('plan.result.ascent')}</dt>
          <dd className="font-mono font-semibold">
            {r}
            {formatNumber(a.ascentM, lang)}
            <span className="ml-0.5 text-muted">m</span>
          </dd>
        </div>
        <div>
          <dt className="text-muted">{t('decide.routes.time')}</dt>
          <dd className="font-mono font-semibold">
            {r}
            {formatDuration(lo, t)}
            {hi !== lo ? `–${formatDuration(hi, t)}` : ''}
          </dd>
        </div>
      </dl>
      <Button size="sm" icon="route" block className="mt-3" onClick={openInPlan}>
        {t('decide.routes.open')}
      </Button>
    </li>
  );
}

/**
 * Suggested ascents for a summit: the nearest road access points on different sides,
 * each routed on OSM paths. Selecting one shows it on the summit map.
 */
export function SuggestedRoutes({
  summit,
  selectedId,
  onSelect,
}: {
  summit: SummitRef;
  selectedId: string | null;
  onSelect: (route: SuggestedRoute | null) => void;
}) {
  const { t } = useTranslation();
  const routes = useSuggestedRoutes(summit.id);

  return (
    <Card aria-labelledby="suggested-routes-title">
      <CardTitle icon="route" id="suggested-routes-title">
        {t('decide.routes.title')}
      </CardTitle>
      {routes.isPending ? (
        <LoadingBlock lines={3} label={t('decide.routes.loading')} />
      ) : routes.isError ? (
        <ErrorState error={routes.error} onRetry={() => void routes.refetch()} />
      ) : (
        <>
          {routes.data.items.length === 0 ? (
            <p className="text-sm text-ink-2">{t('decide.routes.none')}</p>
          ) : (
            <>
              <p className="mb-3 text-sm text-ink-2">{t('decide.routes.body')}</p>
              <ul className="space-y-2">
                {routes.data.items.map((r) => (
                  <RouteOption
                    key={r.start.id}
                    route={r}
                    summit={summit}
                    selected={r.start.id === selectedId}
                    onSelect={() => onSelect(r.start.id === selectedId ? null : r)}
                  />
                ))}
              </ul>
            </>
          )}
          <div className="mt-3 space-y-3">
            <Warnings codes={routes.data.meta.warnings} />
            <Sources meta={routes.data.meta} />
          </div>
        </>
      )}
    </Card>
  );
}
