// k6 load test for POST /api/briefings (T-504): 20 VUs, p95 < 2.5 s.
// Run against docker compose (bff + WireMock upstreams), never against real upstreams:
//   k6 run -e BASE_URL=http://localhost:8080 tools/k6/briefing.js
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8080';
// Canonical example polyline (contracts/examples/analyzeRoute.ok.json); override with POLYLINE.
const POLYLINE = __ENV.POLYLINE || 'o~rsFqgwfCoA_DwB{EiDsGeAeEsBqF}AiEcCoGeBkD_AqCqBaGcAsDcBkE';

export const options = {
  scenarios: {
    briefing: { executor: 'constant-vus', vus: 20, duration: __ENV.DURATION || '2m' },
  },
  thresholds: {
    http_req_duration: ['p(95)<2500'],
    http_req_failed: ['rate<0.01'],
  },
};

const START_TIMES = ['06:00', '06:30', '07:00', '07:30', '08:00'];

function isoDate(offsetDays) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

export default function () {
  const body = JSON.stringify({
    polyline: POLYLINE,
    date: isoDate(Math.floor(Math.random() * 5)),
    startTime: START_TIMES[Math.floor(Math.random() * START_TIMES.length)],
  });
  const res = http.post(`${BASE_URL}/api/briefings`, body, {
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'zlapi-k6' },
    tags: { name: 'POST /api/briefings' },
  });
  check(res, {
    'status 200': (r) => r.status === 200,
    'has verdict': (r) => r.status === 200 && typeof r.json('verdict') === 'string',
  });
  sleep(1);
}
