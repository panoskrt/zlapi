import { http, HttpResponse } from 'msw';
import type { Schemas } from '../api/client';
import { daysBetween, todayInAthens } from '../lib/format';
import { getScenario } from './scenario';
import configOk from '@contracts/examples/getConfig.ok.json';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import routeOutOfArea from '@contracts/examples/analyzeRoute.out_of_area.json';
import routeTooLarge from '@contracts/examples/analyzeRoute.too_large.json';
import briefingOk from '@contracts/examples/createBriefing.ok.json';
import briefingFireDegraded from '@contracts/examples/createBriefing.fire_degraded.json';
import fireOk from '@contracts/examples/getFireDanger.ok.json';
import fireUnavailable from '@contracts/examples/getFireDanger.unavailable.json';
import herdOk from '@contracts/examples/getHerdSafety.ok.json';
import rescueDay from '@contracts/examples/getRescueContext.day.json';
import rescueNight from '@contracts/examples/getRescueContext.night.json';
import summitOk from '@contracts/examples/getSummit.ok.json';
import summitNotFound from '@contracts/examples/getSummit.not_found.json';
import windowGo from '@contracts/examples/getSummitWindow.go.json';
import windowCaution from '@contracts/examples/getSummitWindow.caution.json';
import windowNoGo from '@contracts/examples/getSummitWindow.no_go.json';
import windowStale from '@contracts/examples/getSummitWindow.stale.json';
import windowClimatology from '@contracts/examples/getSummitWindow.climatology.json';
import wildlifeOk from '@contracts/examples/getWildlifeSpecies.ok.json';
import summitsOk from '@contracts/examples/listSummits.ok.json';
import suggestedRoutesOk from '@contracts/examples/getSuggestedRoutes.ok.json';

const PROBLEM = { 'Content-Type': 'application/problem+json' };

const unavailable = {
  type: 'https://datatracker.ietf.org/doc/html/rfc9110#section-15.6.4',
  title: 'Upstream unavailable',
  status: 503,
  code: 'upstream.unavailable',
};

function problem(body: { status: number }) {
  return HttpResponse.json(body, { status: body.status, headers: PROBLEM });
}

/** Rewrites every occurrence of the example's date so hourly times follow the requested date. */
/** Moves an example (July, +03:00) to another date, keeping wall-clock times in Europe/Athens. */
function moveDate(json: string, from: string, to: string): string {
  const name = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Athens',
    timeZoneName: 'shortOffset',
  })
    .formatToParts(new Date(`${to}T12:00:00Z`))
    .find((p) => p.type === 'timeZoneName')?.value;
  const offset = name === 'GMT+2' ? '+02:00' : '+03:00';
  return json.split(from).join(to).split('+03:00').join(offset);
}

function withDate<T extends { date: string }>(example: T, date: string): T {
  return JSON.parse(moveDate(JSON.stringify(example), example.date, date)) as T;
}

function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const HORIZON_DAYS = configOk.client.forecastHorizonDays;
const summits = summitsOk.items as Schemas['SummitRef'][];

function windowFor(date: string): { date: string } {
  switch (getScenario()) {
    case 'stale':
      return withDate(windowStale, date);
    case 'climatology':
      return withDate(windowClimatology, date);
    case 'no_go':
      return withDate(windowNoGo, date);
    case 'caution':
      return withDate(windowCaution, date);
    default: {
      const offset = daysBetween(todayInAthens(), date);
      if (offset >= HORIZON_DAYS) return withDate(windowClimatology, date);
      const cycle = [windowGo, windowCaution, windowNoGo][((offset % 3) + 3) % 3] ?? windowGo;
      return withDate(cycle, date);
    }
  }
}

export const handlers = [
  http.get('*/api/config', () => HttpResponse.json(configOk)),

  http.get('*/api/summits', ({ request }) => {
    if (getScenario() === 'error') return problem(unavailable);
    const url = new URL(request.url);
    const q = fold(url.searchParams.get('q') ?? '');
    const featured = url.searchParams.get('featured');
    const [w = -180, south = -90, e = 180, n = 90] =
      url.searchParams.get('bbox')?.split(',').map(Number) ?? [];
    const items = summits.filter(
      (s) =>
        (!q || fold(`${s.names.el} ${s.names.en} ${s.id}`).includes(q)) &&
        (featured !== 'true' || s.featured) &&
        s.lon >= w &&
        s.lat >= south &&
        s.lon <= e &&
        s.lat <= n,
    );
    return HttpResponse.json({ ...summitsOk, items });
  }),

  http.get('*/api/summits/:id/window', ({ params, request }) => {
    if (getScenario() === 'error') return problem(unavailable);
    const id = String(params.id);
    const summit = summits.find((s) => s.id === id);
    if (!summit) return problem(summitNotFound);
    const date = new URL(request.url).searchParams.get('date') ?? todayInAthens();
    return HttpResponse.json({ ...windowFor(date), summit });
  }),

  http.get('*/api/summits/:id/routes', ({ params }) => {
    if (getScenario() === 'error') return problem(unavailable);
    const summit = summits.find((s) => s.id === String(params.id));
    if (!summit) return problem(summitNotFound);
    return HttpResponse.json({ ...suggestedRoutesOk, summit });
  }),

  http.get('*/api/summits/:id', ({ params }) => {
    if (getScenario() === 'error') return problem(unavailable);
    const summit = summits.find((s) => s.id === String(params.id));
    if (!summit) return problem(summitNotFound);
    return HttpResponse.json({ ...summitOk, summit });
  }),

  http.post('*/api/routes/analyze', async ({ request }) => {
    switch (getScenario()) {
      case 'error':
        return problem(unavailable);
      case 'out_of_area':
        return problem(routeOutOfArea);
      case 'too_large':
        return problem(routeTooLarge);
      default: {
        // Echo the submitted geometry so the mocked route is drawn where the user put it.
        const body = (await request.json().catch(() => ({}))) as { polyline?: unknown };
        const polyline =
          typeof body.polyline === 'string' && body.polyline.length > 0
            ? body.polyline
            : routeOk.polyline;
        return HttpResponse.json({ ...routeOk, polyline });
      }
    }
  }),

  http.post('*/api/briefings', async ({ request }) => {
    if (getScenario() === 'error') return problem(unavailable);
    const body = (await request.json()) as { date?: string };
    const example = getScenario() === 'fire_degraded' ? briefingFireDegraded : briefingOk;
    const exampleDate = example.schedule[0]?.time.slice(0, 10) ?? '2026-07-02';
    const date = body.date ?? exampleDate;
    const json = moveDate(JSON.stringify(example), exampleDate, date);
    return HttpResponse.json(JSON.parse(json) as Schemas['Briefing']);
  }),

  http.get('*/api/fire/danger', () => {
    if (getScenario() === 'error') return problem(unavailable);
    return HttpResponse.json(getScenario() === 'fire_degraded' ? fireUnavailable : fireOk);
  }),

  http.get('*/api/wildlife/species', () => {
    if (getScenario() === 'error') return problem(unavailable);
    return HttpResponse.json(wildlifeOk);
  }),

  http.get('*/api/safety/animals', () => {
    if (getScenario() === 'error') return problem(unavailable);
    return HttpResponse.json(herdOk);
  }),

  http.get('*/api/rescue/context', () => {
    if (getScenario() === 'error') return problem(unavailable);
    return HttpResponse.json(getScenario() === 'night' ? rescueNight : rescueDay);
  }),
];
