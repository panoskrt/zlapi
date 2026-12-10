import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LOADING_BAR_DELAY_MS, LoadingBar } from './LoadingBar';

function Pending({ until }: { until: Promise<string> }) {
  useQuery({ queryKey: ['pending'], queryFn: () => until });
  return null;
}

function setup(until: Promise<string>) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <LoadingBar />
      <Pending until={until} />
    </QueryClientProvider>,
  );
}

describe('LoadingBar', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('appears after a short delay while a request is in flight, and goes away when it ends', async () => {
    let resolve: (v: string) => void = () => undefined;
    setup(new Promise<string>((r) => (resolve = r)));

    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    await act(() => vi.advanceTimersByTimeAsync(LOADING_BAR_DELAY_MS));
    expect(screen.getByRole('progressbar', { name: 'Loading…' })).toBeInTheDocument();

    await act(async () => {
      resolve('done');
      await vi.runAllTimersAsync();
    });
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('never shows for requests that finish before the delay', async () => {
    setup(Promise.resolve('fast'));
    await act(() => vi.advanceTimersByTimeAsync(LOADING_BAR_DELAY_MS * 2));
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });
});
