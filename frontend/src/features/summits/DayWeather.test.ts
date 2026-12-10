import climatology from '@contracts/examples/getSummitWindow.climatology.json';
import go from '@contracts/examples/getSummitWindow.go.json';
import { describe, expect, it } from 'vitest';
import type { SummitWindow } from './api';
import { summarizeDay } from './DayWeather';

describe('summarizeDay', () => {
  it('takes the extremes and the total over the scored forecast hours', () => {
    const s = summarizeDay(go as SummitWindow);
    expect(s).toMatchObject({ kind: 'forecast', tempMinC: 9.5, tempMaxC: 14.2, gustKmh: 38 });
    expect(s?.precipMm).toBeCloseTo(0.3, 5);
  });

  it('uses the median (p50) of the seasonal climatology beyond the forecast range', () => {
    expect(summarizeDay(climatology as SummitWindow)).toEqual({
      kind: 'climatology',
      tempMinC: 10.1,
      tempMaxC: 10.1,
      gustKmh: 31,
      precipMm: 0,
    });
  });

  it('has nothing to show without hourly data or climatology', () => {
    expect(summarizeDay({ ...(go as SummitWindow), hourly: [], climatology: null })).toBeNull();
  });
});
