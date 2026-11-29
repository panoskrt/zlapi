import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { dialEmergency, vibrate } from '../../lib/dial';
import { Icon } from '../../ui/Icon';
import { cx } from '../../ui/primitives';

export const HOLD_MS = 10_000;
const TICK_MS = 100;

type Phase = 'idle' | 'holding' | 'released' | 'calling';

/**
 * The 112 button on Help: it dials only after being held for 10 seconds, so a phone in a pocket or a
 * stray tap can't place an emergency call. Pointer (mouse, touch, pen) and keyboard (hold Space or
 * Enter) both work; progress is shown visually and announced each second to screen readers.
 */
export function HoldToCall() {
  const { t } = useTranslation();
  const hintId = useId();
  const [phase, setPhase] = useState<Phase>('idle');
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = () => {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
    startedAt.current = null;
  };

  useEffect(
    () => () => {
      clear();
      if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    },
    [],
  );

  const settle = (next: Phase, ms: number) => {
    setPhase(next);
    if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    resetTimer.current = setTimeout(() => {
      setPhase('idle');
      setElapsed(0);
    }, ms);
  };

  const start = () => {
    if (startedAt.current !== null || phase === 'calling') return;
    if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    startedAt.current = Date.now();
    setElapsed(0);
    setPhase('holding');
    vibrate(30);
    timer.current = setInterval(() => {
      if (startedAt.current === null) return;
      const ms = Date.now() - startedAt.current;
      setElapsed(Math.min(ms, HOLD_MS));
      if (ms >= HOLD_MS) {
        clear();
        vibrate([120, 60, 120]);
        settle('calling', 4000);
        dialEmergency();
      }
    }, TICK_MS);
  };

  const release = () => {
    if (startedAt.current === null) return;
    clear();
    settle('released', 2500);
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    // Keep receiving events if the finger drifts a little off the button.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Older browsers (and jsdom) lack pointer capture; up/cancel still end the hold.
    }
    start();
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      start();
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
    }
  };
  const onKeyUp = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      release();
    }
  };

  const progress = elapsed / HOLD_MS;
  const remaining = Math.max(0, Math.ceil((HOLD_MS - elapsed) / 1000));
  const status =
    phase === 'holding'
      ? t('help.hold.keepHolding', { s: remaining })
      : phase === 'released'
        ? t('help.hold.released')
        : phase === 'calling'
          ? t('help.hold.calling')
          : t('help.call112Sub');

  return (
    <div>
      <button
        type="button"
        aria-describedby={hintId}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
        onBlur={release}
        onContextMenu={(e) => e.preventDefault()}
        className={cx(
          'relative flex min-h-[96px] w-full touch-none select-none items-center justify-center gap-4 overflow-hidden rounded-panel bg-emergency px-6 text-white shadow-lg transition',
          'focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-help-accent [-webkit-touch-callout:none]',
          phase === 'holding' ? 'scale-[0.99]' : 'hover:brightness-110',
        )}
      >
        {/* Progress fill grows left to right while held. */}
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-black/25"
          style={{
            width: `${progress * 100}%`,
            transition: phase === 'holding' ? `width ${TICK_MS}ms linear` : 'width 200ms ease-out',
          }}
        />
        <span className="relative flex items-center gap-4">
          <span className="relative flex h-14 w-14 shrink-0 items-center justify-center">
            <svg viewBox="0 0 56 56" className="absolute inset-0" aria-hidden="true">
              <circle
                cx="28"
                cy="28"
                r="25"
                fill="none"
                stroke="rgba(255,255,255,0.3)"
                strokeWidth="4"
              />
              <circle
                cx="28"
                cy="28"
                r="25"
                fill="none"
                stroke="#fff"
                strokeWidth="4"
                strokeLinecap="round"
                strokeDasharray={`${2 * Math.PI * 25 * progress} ${2 * Math.PI * 25}`}
                transform="rotate(-90 28 28)"
              />
            </svg>
            {phase === 'holding' ? (
              <span className="font-mono text-xl font-bold" aria-hidden="true">
                {remaining}
              </span>
            ) : (
              <Icon name="phone" size={26} strokeWidth={2.2} />
            )}
          </span>
          <span className="text-left">
            <span className="block text-3xl font-extrabold leading-none">{t('help.call112')}</span>
            <span className="mt-1 block text-sm font-semibold text-white">{status}</span>
          </span>
        </span>
      </button>
      <p
        id={hintId}
        className="mt-2 flex items-center justify-center gap-1.5 text-center text-xs text-help-muted"
      >
        <Icon name="clock" size={14} />
        {t('help.hold.hint')}
      </p>
      {/* Announce whole seconds and outcomes without re-reading the button. */}
      <p className="sr-only" aria-live="assertive">
        {phase === 'holding'
          ? t('help.hold.secondsLeft', { s: remaining })
          : phase === 'idle'
            ? ''
            : status}
      </p>
    </div>
  );
}
