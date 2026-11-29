import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoute } from '../test/render';

describe('Layout', () => {
  it('redirects / to /plan and shows header nav and tab bar', async () => {
    const { router } = renderRoute('/');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Plan a route' }),
    ).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/plan');
    const tabs = screen.getByTestId('tab-bar');
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((a) => a.textContent),
    ).toEqual(['⛰Plan', '◐Decide', '⚑Safety', '✚Help']);
    expect(
      within(screen.getByTestId('header-nav')).getByRole('link', { name: 'Briefing' }),
    ).toBeInTheDocument();
  });

  it('switching language changes the nav labels', async () => {
    const { user } = renderRoute('/about');
    await screen.findByRole('heading', { level: 1, name: 'Methodology' });
    const nav = screen.getByTestId('header-nav');
    expect(within(nav).getByRole('link', { name: 'Plan' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ΕΛ' }));
    expect(within(nav).getByRole('link', { name: 'Σχεδιασμός' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ΕΛ' })).toHaveAttribute('aria-pressed', 'true');
    expect(document.documentElement.lang).toBe('el');
    await user.click(screen.getByRole('button', { name: 'EN' }));
    expect(within(nav).getByRole('link', { name: 'Plan' })).toBeInTheDocument();
  });

  it('renders not found for unknown routes and has no /report route', async () => {
    renderRoute('/report');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
