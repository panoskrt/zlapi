import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ElevationChart, type ProfilePoint } from './ElevationChart';

const profile: ProfilePoint[] = [
  { km: 0, altM: 1100, gradePct: 5 },
  { km: 1, altM: 1300, gradePct: 20 },
  { km: 2, altM: 1700, gradePct: 40 },
  { km: 3, altM: 1650, gradePct: -5 },
];

describe('ElevationChart', () => {
  it('draws the profile with a hint until a position is chosen', () => {
    render(<ElevationChart profile={profile} onHover={vi.fn()} />);
    expect(screen.getByTestId('elevation-profile')).toBeInTheDocument();
    expect(screen.getByText('Elevation profile, coloured by steepness')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Move along the profile to see the point on the map',
    );
  });

  it('the range input moves the readout and reports the km', () => {
    const onHover = vi.fn();
    render(<ElevationChart profile={profile} onHover={onHover} />);
    const slider = screen.getByRole('slider', { name: 'Position on route' });
    expect(slider).toHaveAttribute('max', '3');
    fireEvent.change(slider, { target: { value: '2' } });
    expect(onHover).toHaveBeenLastCalledWith(2);
    expect(screen.getByRole('status')).toHaveTextContent('2.0 km · 1,700 m · 40 %');
    fireEvent.change(slider, { target: { value: '0.9' } });
    expect(onHover).toHaveBeenLastCalledWith(0.9);
    expect(screen.getByRole('status')).toHaveTextContent('1.0 km · 1,300 m · 20 %');
  });

  it('leaving the chart clears the hover', () => {
    const onHover = vi.fn();
    render(<ElevationChart profile={profile} onHover={onHover} />);
    fireEvent.pointerLeave(screen.getByTestId('elevation-profile'));
    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  it('renders nothing for fewer than two points', () => {
    const { container } = render(
      <ElevationChart profile={profile.slice(0, 1)} onHover={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });
});
