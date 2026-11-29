import { tokens } from '../../tailwind.config';

export const BANDS = ['lt10', '10to25', '25to40', 'gt40'] as const;
export type Band = (typeof BANDS)[number];

/** Fill colours (bars, legends) — §8 steep-1..4. */
export const BAND_FILL: Record<Band, string> = {
  lt10: tokens['steep-1'],
  '10to25': tokens['steep-2'],
  '25to40': tokens['steep-3'],
  gt40: tokens['steep-4'],
};

/** Map line colours — band 1 uses the darker map line #7FB38F (§8). */
export const BAND_LINE: Record<Band, string> = {
  ...BAND_FILL,
  lt10: tokens['steep-1-line'],
};
