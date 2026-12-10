import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from './primitives';

/** Requests faster than this never show the bar, so quick answers do not flicker. */
export const LOADING_BAR_DELAY_MS = 250;

/**
 * Thin indeterminate bar along the bottom edge of the app header while any server request is in
 * flight: first loads and background refetches (e.g. after changing the date) alike.
 */
export function LoadingBar({ dark }: { dark?: boolean }) {
  const { t } = useTranslation();
  const busy = useIsFetching() + useIsMutating() > 0;
  const [delayPassed, setDelayPassed] = useState(false);

  // State changes only from timers: arm after the delay while busy, disarm once idle.
  useEffect(() => {
    const timer = setTimeout(() => setDelayPassed(busy), busy ? LOADING_BAR_DELAY_MS : 0);
    return () => clearTimeout(timer);
  }, [busy]);

  const visible = busy && delayPassed;
  if (!visible) return null;
  return (
    <div
      role="progressbar"
      aria-label={t('state.loading')}
      className="no-print pointer-events-none absolute inset-x-0 bottom-0 h-[3px] overflow-hidden"
    >
      <div className={cx('loading-bar h-full w-1/3', dark ? 'bg-help-text' : 'bg-accent')} />
    </div>
  );
}
