import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';
import { tokens } from '../../tailwind.config';
import { useLanguage } from '../lib/i18n';
import { formatNumber } from '../lib/format';

export interface ProfilePoint {
  km: number;
  altM: number;
  gradePct: number;
}

interface Props {
  profile: ProfilePoint[];
  /** Called with the hovered distance (km) or null when the pointer leaves. */
  onHover: (km: number | null) => void;
  height?: number;
}

function nearestIndex(profile: ProfilePoint[], km: number): number {
  let best = 0;
  profile.forEach((p, i) => {
    const b = profile[best];
    if (b && Math.abs(p.km - km) < Math.abs(b.km - km)) best = i;
  });
  return best;
}

/**
 * uPlot elevation profile. Hovering moves the linked map marker; the range input gives keyboard and
 * screen-reader users the same control.
 */
export function ElevationProfile({ profile, onHover, height = 180 }: Props) {
  const { t } = useTranslation();
  const lang = useLanguage();
  const containerRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const onHoverRef = useRef(onHover);
  const [cursorKm, setCursorKm] = useState<number | null>(null);
  const sliderId = useId();

  useEffect(() => {
    onHoverRef.current = onHover;
  }, [onHover]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || profile.length < 2) return;
    const data: uPlot.AlignedData = [profile.map((p) => p.km), profile.map((p) => p.altM)];
    const width = Math.max(280, el.clientWidth || 600);
    const opts: uPlot.Options = {
      width,
      height,
      legend: { show: false },
      cursor: { y: false, points: { size: 8 } },
      scales: { x: { time: false } },
      axes: [
        {
          stroke: tokens.muted,
          grid: { stroke: tokens.line },
          values: (_u, v) => v.map((x) => `${x} km`),
        },
        {
          stroke: tokens.muted,
          grid: { stroke: tokens.line },
          values: (_u, v) => v.map((x) => `${x} m`),
          size: 56,
        },
      ],
      series: [
        {},
        {
          stroke: tokens.accent,
          width: 2,
          fill: tokens['accent-soft'],
        },
      ],
      hooks: {
        setCursor: [
          (u) => {
            const idx = u.cursor.idx;
            const km = idx === null || idx === undefined ? null : (u.data[0][idx] ?? null);
            setCursorKm(km);
            onHoverRef.current(km);
          },
        ],
      },
    };
    const plot = new uPlot(opts, data, el);
    plotRef.current = plot;
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        if (el.clientWidth > 0) plot.setSize({ width: el.clientWidth, height });
      });
      observer.observe(el);
    }
    return () => {
      observer?.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [profile, height]);

  const maxKm = profile[profile.length - 1]?.km ?? 0;
  const current = cursorKm === null ? null : profile[nearestIndex(profile, cursorKm)];

  return (
    <figure>
      <figcaption className="sr-only">{t('plan.profile.caption')}</figcaption>
      <div
        ref={containerRef}
        className="w-full overflow-hidden"
        style={{ minHeight: height }}
        aria-hidden="true"
        data-testid="elevation-profile"
        onMouseLeave={() => {
          setCursorKm(null);
          onHoverRef.current(null);
        }}
      />
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <label htmlFor={sliderId} className="text-sm text-ink-2">
          {t('plan.profile.position')}
        </label>
        <input
          id={sliderId}
          type="range"
          min={0}
          max={maxKm}
          step={0.1}
          value={cursorKm ?? 0}
          onChange={(e) => {
            const km = Number(e.target.value);
            setCursorKm(km);
            onHoverRef.current(km);
            const plot = plotRef.current;
            if (plot) {
              const idx = nearestIndex(profile, km);
              plot.setCursor({ left: plot.valToPos(profile[idx]?.km ?? 0, 'x'), top: 0 });
            }
          }}
          className="min-h-touch flex-1 accent-accent"
        />
        <output className="font-mono text-sm" aria-live="polite">
          {current
            ? t('plan.profile.readout', {
                km: formatNumber(current.km, lang, 1),
                alt: formatNumber(current.altM, lang, 0),
                grade: formatNumber(current.gradePct, lang, 0),
              })
            : t('plan.profile.hint')}
        </output>
      </div>
    </figure>
  );
}
