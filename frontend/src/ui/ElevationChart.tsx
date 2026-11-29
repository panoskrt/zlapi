import { useId, useMemo, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { formatNumber } from '../lib/format';
import { useLanguage } from '../lib/i18n';
import { BAND_COLOR, type Band } from './domain';

export interface ProfilePoint {
  km: number;
  altM: number;
  gradePct: number;
}

const W = 1000;
const PAD = { top: 12, right: 12, bottom: 64, left: 80 };

function bandOf(grade: number): Band {
  const g = Math.abs(grade);
  return g < 10 ? 'lt10' : g < 25 ? '10to25' : g < 40 ? '25to40' : 'gt40';
}

function niceStep(range: number, target: number): number {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

/**
 * Elevation profile coloured by steepness band (§9 /plan). Pointer hover and the range input both move
 * the linked map marker, so keyboard and screen-reader users get the same control.
 */
export function ElevationChart({
  profile,
  onHover,
  height = 168,
}: {
  profile: ProfilePoint[];
  onHover: (km: number | null) => void;
  height?: number;
}) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const svgRef = useRef<SVGSVGElement>(null);
  const [cursor, setCursor] = useState<number | null>(null);
  const sliderId = useId();
  const H = height * 4;

  const geo = useMemo(() => {
    if (profile.length < 2) return null;
    const maxKm = profile[profile.length - 1]?.km ?? 1;
    const alts = profile.map((p) => p.altM);
    const min = Math.min(...alts);
    const max = Math.max(...alts);
    const span = Math.max(100, max - min);
    const lo = Math.max(0, Math.floor((min - span * 0.08) / 50) * 50);
    const hi = Math.ceil((max + span * 0.08) / 50) * 50;
    const x = (km: number) => PAD.left + ((W - PAD.left - PAD.right) * km) / maxKm;
    const y = (alt: number) => PAD.top + ((H - PAD.top - PAD.bottom) * (hi - alt)) / (hi - lo);
    const bands = profile.slice(1).map((p, i) => {
      const a = profile[i] ?? p;
      return {
        band: bandOf((a.gradePct + p.gradePct) / 2),
        d: `M${x(a.km)},${y(a.altM)} L${x(p.km)},${y(p.altM)} L${x(p.km)},${y(lo)} L${x(a.km)},${y(lo)} Z`,
      };
    });
    const line = profile
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${x(p.km).toFixed(1)},${y(p.altM).toFixed(1)}`)
      .join(' ');
    const yStep = niceStep(hi - lo, 4);
    const yTicks: number[] = [];
    for (let v = Math.ceil(lo / yStep) * yStep; v <= hi; v += yStep) yTicks.push(v);
    const xStep = niceStep(maxKm, 6);
    const xTicks: number[] = [];
    for (let v = 0; v <= maxKm + 1e-9; v += xStep) xTicks.push(Number(v.toFixed(3)));
    return { maxKm, x, y, bands, line, yTicks, xTicks, lo };
  }, [profile, H]);

  if (!geo) return null;

  const nearest = (km: number) =>
    profile.reduce((best, p) => (Math.abs(p.km - km) < Math.abs(best.km - km) ? p : best));
  const current = cursor === null ? null : nearest(cursor);

  const move = (km: number | null) => {
    setCursor(km);
    onHover(km);
  };
  const onPointer = (e: PointerEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const vx = ((e.clientX - rect.left) / rect.width) * W;
    const km = ((vx - PAD.left) / (W - PAD.left - PAD.right)) * geo.maxKm;
    move(Math.max(0, Math.min(geo.maxKm, km)));
  };

  return (
    <figure className="select-none">
      <figcaption className="sr-only">{t('ui.profileCaption')}</figcaption>
      <div className="relative" style={{ height }}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="block w-full touch-none"
          style={{ height }}
          aria-hidden="true"
          data-testid="elevation-profile"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => move(null)}
        >
          {geo.yTicks.map((v) => (
            <line
              key={v}
              x1={PAD.left}
              x2={W - PAD.right}
              y1={geo.y(v)}
              y2={geo.y(v)}
              stroke="#E2E6DF"
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          ))}
          {geo.bands.map((b, i) => (
            <path key={i} d={b.d} fill={BAND_COLOR[b.band]} opacity={0.85} />
          ))}
          <path
            d={geo.line}
            fill="none"
            stroke="#16201A"
            strokeWidth={2}
            vectorEffect="non-scaling-stroke"
          />
          {current ? (
            <g>
              <line
                x1={geo.x(current.km)}
                x2={geo.x(current.km)}
                y1={PAD.top}
                y2={H - PAD.bottom}
                stroke="#16201A"
                strokeWidth={1.5}
                strokeDasharray="6 6"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          ) : null}
        </svg>
        {/* Axis labels as HTML so the stretched SVG doesn't distort text. */}
        {geo.yTicks.map((v) => (
          <span
            key={v}
            className="pointer-events-none absolute left-0 -translate-y-1/2 font-mono text-[10px] text-muted"
            style={{
              top: `${(geo.y(v) / H) * 100}%`,
              width: `${((PAD.left - 6) / W) * 100}%`,
              textAlign: 'right',
            }}
          >
            {formatNumber(v, lang)}
          </span>
        ))}
        {geo.xTicks.map((v) => (
          <span
            key={v}
            className="pointer-events-none absolute bottom-0 -translate-x-1/2 font-mono text-[10px] text-muted"
            style={{ left: `${(geo.x(v) / W) * 100}%` }}
          >
            {formatNumber(v, lang, v % 1 === 0 ? 0 : 1)}
          </span>
        ))}
        {current ? (
          <span
            className="pointer-events-none absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-ink shadow"
            style={{
              left: `${(geo.x(current.km) / W) * 100}%`,
              top: `${(geo.y(current.altM) / H) * 100}%`,
            }}
          />
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={sliderId} className="text-xs font-semibold text-ink-2">
          {t('ui.profilePosition')}
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={geo.maxKm}
          step={0.05}
          value={cursor ?? 0}
          onChange={(e) => move(Number(e.target.value))}
          className="min-h-touch min-w-[120px] flex-1 accent-accent"
        />
        <output className="min-w-[13rem] text-right font-mono text-xs text-ink" aria-live="polite">
          {current
            ? t('ui.profileReadout', {
                km: formatNumber(current.km, lang, 1),
                alt: formatNumber(current.altM, lang),
                grade: formatNumber(current.gradePct, lang),
              })
            : t('ui.profileHint')}
        </output>
      </div>
    </figure>
  );
}
