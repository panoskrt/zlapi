import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderRoute } from '../../test/render';
import { DATA_SOURCES } from './sources';

describe('info pages', () => {
  it('/data lists every source with licence and link', async () => {
    renderRoute('/data');
    const list = await screen.findByTestId('data-sources');
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(DATA_SOURCES.length);
    for (const name of [
      'OpenStreetMap',
      'Open-Meteo',
      'openrouteservice',
      'EFFIS',
      'GBIF',
      'Protomaps',
    ]) {
      expect(within(list).getAllByRole('link', { name: new RegExp(name) })[0]).toHaveAttribute(
        'href',
      );
    }
    expect(within(list).getAllByText(/Licence/)).toHaveLength(DATA_SOURCES.length);
  });

  it('/about explains the methodology', async () => {
    renderRoute('/about');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Methodology' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Summit go / no-go' })).toBeInTheDocument();
  });

  it('/disclaimer shows the (pending H1) disclaimer text', async () => {
    renderRoute('/disclaimer');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Disclaimer' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/pending review \(H1\)/)).toBeInTheDocument();
    expect(screen.getByText('In an emergency call 112.')).toBeInTheDocument();
  });
});
