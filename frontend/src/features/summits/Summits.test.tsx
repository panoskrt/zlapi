import { screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { server } from '../../mocks/node';
import { setScenario } from '../../mocks/scenario';
import { renderRoute } from '../../test/render';
import { addDays, todayInAthens } from '../../lib/format';

describe('/summits', () => {
  it('lists featured summits and searches accent-insensitively', async () => {
    const { user } = renderRoute('/summits');
    const featured = await screen.findByTestId('featured-list');
    expect(within(featured).getAllByRole('link')).toHaveLength(3);
    await user.type(screen.getByRole('searchbox', { name: 'Search summits' }), 'μυτικας');
    const results = await screen.findByTestId('search-results');
    await waitFor(() => expect(within(results).getAllByRole('link')).toHaveLength(1));
    expect(within(results).getByRole('link')).toHaveAttribute('href', '/summits/olympus-mytikas');
  });

  it('shows an empty search result', async () => {
    const { user } = renderRoute('/summits');
    await screen.findByTestId('featured-list');
    await user.type(screen.getByRole('searchbox'), 'zzz');
    expect(await screen.findByText('No summits match your search.')).toBeInTheDocument();
  });

  it('shows an error state', async () => {
    setScenario('error');
    renderRoute('/summits');
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
  });
});

describe('/summits/:id', () => {
  it('renders header, date strip, verdict with text, factors, hourly table, disclaimer and freshness', async () => {
    const today = todayInAthens();
    renderRoute(`/summits/olympus-mytikas?date=${today}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Mytikas' })).toBeInTheDocument();
    expect(screen.getByText('2,918 m')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Save/ })).toBeInTheDocument();
    const strip = await screen.findByTestId('date-strip');
    expect(within(strip).getAllByRole('button')).toHaveLength(5);

    const window = await screen.findByTestId('window');
    expect(window).toHaveAttribute('data-date', today);
    // Default scenario: day 0 → go. Verdict is text, not colour alone.
    expect(screen.getByTestId('verdict-text')).toHaveTextContent('Good to go');
    expect(screen.getByRole('img', { name: 'Score 95 of 100' })).toBeInTheDocument();
    expect(screen.getByTestId('headline')).toHaveTextContent('Good conditions expected.');
    const factors = screen.getByTestId('factor-list');
    expect(within(factors).getAllByRole('listitem')).toHaveLength(7);
    expect(within(factors).getByText('Wind gusts')).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'Hourly forecast at summit altitude' }),
    ).toBeInTheDocument();
    expect(screen.getAllByText('Best window').length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('disclaimer').length).toBeGreaterThan(0);
    expect(screen.getByTestId('freshness')).toHaveTextContent('Forecast issued');
    expect(screen.getByLabelText('Data sources')).toHaveTextContent('Open-Meteo');
  });

  it('switching the date updates the factors', async () => {
    const today = todayInAthens();
    const { user } = renderRoute(`/summits/olympus-mytikas?date=${today}`);
    await screen.findByTestId('window');
    expect(screen.getByTestId('verdict-text')).toHaveTextContent('Good to go');
    const strip = screen.getByTestId('date-strip');
    const [, second] = within(strip).getAllByRole('button');
    if (!second) throw new Error('missing day');
    await user.click(second);
    await waitFor(() =>
      expect(screen.getByTestId('window')).toHaveAttribute('data-date', addDays(today, 1)),
    );
    expect(screen.getByTestId('verdict-text')).toHaveTextContent('Go with caution');
    const gusts = screen.getByTestId('factor-list').querySelector('[data-factor="gusts"]');
    expect(gusts).toHaveTextContent('Caution');
  });

  it('greys out a stale score and says the forecast is old', async () => {
    setScenario('stale');
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByTestId('stale-message')).toHaveTextContent('The forecast is old');
    expect(screen.getByTestId('score-ring')).toHaveAttribute('data-stale', 'true');
    expect(screen.getByText(/older than expected/)).toBeInTheDocument();
  });

  it('climatology shows a seasonal outlook and no score', async () => {
    setScenario('climatology');
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByTestId('seasonal-outlook')).toHaveTextContent('Seasonal outlook');
    expect(screen.queryByTestId('score-ring')).not.toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: 'Typical conditions (p10 / p50 / p90)' }),
    ).toBeInTheDocument();
  });

  it('labels days beyond the forecast horizon as seasonal', async () => {
    server.use(
      http.get('*/api/config', () =>
        HttpResponse.json({
          features: { calibratedTimeModel: false },
          client: {
            mapStyleUrl: '/tiles/style.json',
            supportedLanguages: ['el', 'en'],
            forecastHorizonDays: 2,
            staleAfterHours: 6,
          },
        }),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    const strip = await screen.findByTestId('date-strip');
    await waitFor(() => expect(within(strip).getAllByText('Seasonal')).toHaveLength(3));
  });

  it('shows no-go with its text', async () => {
    setScenario('no_go');
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByTestId('verdict-text')).toHaveTextContent('Do not go');
    expect(screen.getByTestId('headline')).toHaveTextContent('Thunderstorms are likely');
  });

  it('shows not found for an unknown summit', async () => {
    renderRoute('/summits/nowhere');
    expect(await screen.findByRole('alert')).toHaveTextContent('Not found.');
  });

  it('shows an error state when the window fails', async () => {
    server.use(
      http.get('*/api/summits/:id/window', () =>
        HttpResponse.json({ status: 503, code: 'upstream.unavailable' }, { status: 503 }),
      ),
    );
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByRole('alert')).toHaveTextContent('temporarily unavailable');
  });

  it('saves the summit on this device', async () => {
    const { user } = renderRoute('/summits/olympus-mytikas');
    await screen.findByRole('heading', { level: 1, name: 'Mytikas' });
    await user.click(screen.getByRole('button', { name: /Save/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Saved/ })).toHaveAttribute('aria-pressed', 'true'),
    );
  });

  it('shows loading while the window loads', async () => {
    server.use(http.get('*/api/summits/:id/window', () => new Promise<never>(() => undefined)));
    renderRoute('/summits/olympus-mytikas');
    expect(await screen.findByText('Loading the forecast…')).toBeInTheDocument();
  });
});
