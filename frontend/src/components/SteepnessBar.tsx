import { useTranslation } from 'react-i18next';
import { useLanguage } from '../lib/i18n';
import { formatNumber } from '../lib/format';
import { BAND_FILL, BANDS, type Band } from './steepness';

export function SteepnessLegend({ compact = false }: { compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <ul className={`flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2 ${compact ? '' : 'mt-2'}`}>
      {BANDS.map((b) => (
        <li key={b} className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className="inline-block h-2.5 w-4 rounded-sm"
            style={{ background: BAND_FILL[b] }}
          />
          {t(`steepness.band.${b}`)}
        </li>
      ))}
    </ul>
  );
}

/** Stacked bar of distance share per steepness band; each segment also has a text label. */
export function SteepnessBar({ shares }: { shares: { band: Band; sharePct: number }[] }) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const ordered = BANDS.map((b) => ({
    band: b,
    sharePct: shares.find((s) => s.band === b)?.sharePct ?? 0,
  }));
  return (
    <div>
      <div
        className="flex h-4 w-full overflow-hidden rounded-pill border border-line"
        aria-hidden="true"
      >
        {ordered.map((s) =>
          s.sharePct > 0 ? (
            <div key={s.band} style={{ width: `${s.sharePct}%`, background: BAND_FILL[s.band] }} />
          ) : null,
        )}
      </div>
      <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        {ordered.map((s) => (
          <li key={s.band} className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-2.5 w-4 rounded-sm"
              style={{ background: BAND_FILL[s.band] }}
            />
            <span className="text-ink-2">{t(`steepness.band.${s.band}`)}</span>
            <span className="ml-auto font-mono font-semibold">
              {formatNumber(s.sharePct, lang, 0)}%
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
