import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import routeOk from '@contracts/examples/analyzeRoute.ok.json';
import { useTrip } from '../state/trip';
import { el } from '../test/dom';
import { renderRoute } from '../test/render';

describe('Shell', () => {
  it('has a skip link, both navigations, footer links and redirects / to /plan', async () => {
    const { router } = renderRoute('/');
    await waitFor(() => expect(router.state.location.pathname).toBe('/plan'));
    await screen.findByRole('heading', { level: 1, name: 'Where are you heading?' });
    expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute('href', '#main');
    const navs = screen.getAllByRole('navigation', { name: 'Main navigation' });
    expect(navs).toHaveLength(2); // header (≥1024 px) and bottom tab bar
    for (const nav of navs) {
      expect(within(nav).getByRole('link', { name: 'Plan' })).toHaveAttribute('href', '/plan');
      expect(within(nav).getByRole('link', { name: 'Decide' })).toHaveAttribute('href', '/summits');
      expect(within(nav).getByRole('link', { name: 'Safety' })).toHaveAttribute('href', '/safety');
      expect(within(nav).getByRole('link', { name: 'Help' })).toHaveAttribute('href', '/help');
      expect(within(nav).getByRole('link', { name: 'Plan' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
    expect(screen.getByRole('link', { name: 'Saved' })).toHaveAttribute('href', '/saved');
  });

  it('shows the footer on content pages', async () => {
    renderRoute('/about');
    const footer = await screen.findByRole('navigation', { name: 'About this site' });
    expect(within(footer).getByRole('link', { name: 'Data & licences' })).toHaveAttribute(
      'href',
      '/data',
    );
    expect(within(footer).getByRole('link', { name: 'Disclaimer' })).toHaveAttribute(
      'href',
      '/disclaimer',
    );
  });

  it('switching language changes the navigation labels', async () => {
    const { user } = renderRoute('/about');
    await screen.findByRole('heading', { level: 1, name: 'Methodology' });
    const group = screen.getByRole('group', { name: 'Language' });
    const greek = within(group).getByRole('button', { name: 'ΕΛ' });
    const en = within(group).getByRole('button', { name: 'EN' });
    expect(en).toHaveAttribute('aria-pressed', 'true');
    expect(greek).toHaveAttribute('aria-pressed', 'false');

    await user.click(greek);
    expect(greek).toHaveAttribute('aria-pressed', 'true');
    const [nav] = screen.getAllByRole('navigation', { name: 'Κύρια πλοήγηση' });
    expect(within(el(nav)).getByRole('link', { name: 'Σχεδιασμός' })).toBeInTheDocument();
    expect(within(el(nav)).getByRole('link', { name: 'Βοήθεια' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Plan' })).not.toBeInTheDocument();

    await user.click(
      within(screen.getByRole('group', { name: 'Γλώσσα' })).getByRole('button', { name: 'EN' }),
    );
    expect(screen.getAllByRole('link', { name: 'Plan' }).length).toBeGreaterThan(0);
  });

  it('shows the trip chip once a trip exists', async () => {
    renderRoute('/about');
    await screen.findByRole('heading', { level: 1, name: 'Methodology' });
    expect(screen.queryByRole('link', { name: /Briefing/ })).not.toBeInTheDocument();

    useTrip.getState().setRoute(routeOk.polyline, 'Mytikas day');
    const chips = await screen.findAllByRole('link', { name: /Mytikas day/ });
    expect(chips.length).toBeGreaterThan(0);
    for (const chip of chips) {
      expect(chip).toHaveAttribute('href', '/briefing');
      expect(chip).toHaveTextContent(useTrip.getState().startTime);
    }
  });

  it('shows a not-found page inside the shell', async () => {
    renderRoute('/nope');
    expect(await screen.findByText('Page not found')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Plan' })).toHaveAttribute('href', '/plan');
    expect(screen.getAllByRole('navigation', { name: 'Main navigation' })).toHaveLength(2);
  });
});
