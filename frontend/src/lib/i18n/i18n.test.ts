import { describe, expect, it } from 'vitest';
import el from '../../locales/el.json';
import en from '../../locales/en.json';
// The backend's single list of headline and factor codes (PLAN §11.5).
import scoringJson from '@data/scoring.json';

interface Tree {
  [k: string]: string | Tree;
}

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') out.set(key, v);
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv);
  }
  return out;
}

const EL = flatten(el);
const EN = flatten(en);

/** Plural keys (`_one` / `_other`) count as the base key. */
function has(map: Map<string, string>, key: string): boolean {
  return map.has(key) || map.has(`${key}_other`);
}

interface Scoring {
  headlines: { code: string }[];
  penalties: Record<string, unknown>;
}
const scoring = scoringJson as unknown as Scoring;

const FACTOR_CODES = [
  'freezing_level',
  'wind_chill',
  'gusts',
  'storm',
  'fire',
  'visibility',
  'precip',
];
const SECTIONS = ['window', 'fire', 'wildlife', 'safety', 'rescue'];
/** Every meta.warnings code the BFF may emit. */
const WARNING_CODES = [
  'forecast.stale',
  'fire.unavailable',
  'gbif.unavailable',
  'rescue.altitude_unknown',
  'briefing.turnaround_before_summit',
  ...FACTOR_CODES.map((f) => `factor.unknown.${f}`),
  ...SECTIONS.map((s) => `section.degraded.${s}`),
];

describe('locales', () => {
  it('el and en have exactly the same keys', () => {
    const missingInEl = [...EN.keys()].filter((k) => !EL.has(k));
    const missingInEn = [...EL.keys()].filter((k) => !EN.has(k));
    expect(missingInEl).toEqual([]);
    expect(missingInEn).toEqual([]);
  });

  it('no translation is empty and placeholders match', () => {
    for (const [key, value] of EN) {
      expect(value.trim(), key).not.toBe('');
      const elValue = EL.get(key) ?? '';
      expect(elValue.trim(), key).not.toBe('');
      const vars = (s: string) => [...s.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
      expect(vars(elValue), key).toEqual(vars(value));
    }
  });

  it('every headline code in data/scoring.json has el and en text', () => {
    const codes = scoring.headlines.map((h) => h.code);
    expect(codes.length).toBeGreaterThan(0);
    for (const code of codes) {
      expect(EN.has(`headline.${code}`), `en headline.${code}`).toBe(true);
      expect(EL.has(`headline.${code}`), `el headline.${code}`).toBe(true);
    }
  });

  it('every factor code has el and en text', () => {
    const codes = new Set([...FACTOR_CODES, ...Object.keys(scoring.penalties)]);
    for (const code of codes) {
      expect(EN.has(`factor.${code}`), `en factor.${code}`).toBe(true);
      expect(EL.has(`factor.${code}`), `el factor.${code}`).toBe(true);
    }
  });

  it('every meta.warnings code has el and en text', () => {
    for (const code of WARNING_CODES) {
      expect(has(EN, `warnings.${code}`), `en warnings.${code}`).toBe(true);
      expect(has(EL, `warnings.${code}`), `el warnings.${code}`).toBe(true);
    }
  });

  it('disclaimer keys are marked TODO-H1 until approved', () => {
    expect(EN.get('disclaimer._todo')).toMatch(/^TODO-H1/);
    expect(EL.get('disclaimer._todo')).toMatch(/^TODO-H1/);
  });
});
