import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOLD_MS, HoldToCall } from './HoldToCall';

const dial = vi.hoisted(() => vi.fn());
vi.mock('../../lib/dial', () => ({ dialEmergency: dial, vibrate: vi.fn() }));

const button = () => screen.getByRole('button', { name: /Call 112/ });

function advance(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe('HoldToCall', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    dial.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('explains that the button must be held', () => {
    render(<HoldToCall />);
    expect(button()).toHaveAccessibleDescription(/hold for 10 seconds/i);
  });

  it('a tap does not call', () => {
    render(<HoldToCall />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    advance(300);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    fireEvent.click(button());
    expect(screen.getAllByText(/Released too early/).length).toBeGreaterThan(0);
    advance(HOLD_MS);
    expect(dial).not.toHaveBeenCalled();
    expect(screen.queryByText(/Released too early/)).not.toBeInTheDocument(); // the hint clears by itself
  });

  it('releasing at 9.5 s does not call', () => {
    render(<HoldToCall />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    advance(9_500);
    expect(screen.getByText(/Keep holding… 1 s/)).toBeInTheDocument();
    fireEvent.pointerUp(button(), { pointerId: 1 });
    advance(5_000);
    expect(dial).not.toHaveBeenCalled();
  });

  it('holding for 10 seconds calls 112 exactly once', () => {
    render(<HoldToCall />);
    fireEvent.pointerDown(button(), { button: 0, pointerId: 1 });
    advance(5_000);
    expect(screen.getByText(/Keep holding… 5 s/)).toBeInTheDocument();
    advance(5_100);
    expect(dial).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText(/Calling 112/).length).toBeGreaterThan(0);
    advance(5_000);
    fireEvent.pointerUp(button(), { pointerId: 1 });
    expect(dial).toHaveBeenCalledTimes(1);
  });

  it('the right mouse button does nothing', () => {
    render(<HoldToCall />);
    fireEvent.pointerDown(button(), { button: 2, pointerId: 1 });
    advance(HOLD_MS + 500);
    expect(dial).not.toHaveBeenCalled();
  });

  it('works from the keyboard by holding Space, and cancels on key up', () => {
    render(<HoldToCall />);
    button().focus();
    fireEvent.keyDown(button(), { key: ' ' });
    advance(4_000);
    fireEvent.keyUp(button(), { key: ' ' });
    advance(HOLD_MS);
    expect(dial).not.toHaveBeenCalled();

    fireEvent.keyDown(button(), { key: 'Enter' });
    fireEvent.keyDown(button(), { key: 'Enter', repeat: true }); // auto-repeat must not restart the timer
    advance(HOLD_MS + 200);
    expect(dial).toHaveBeenCalledTimes(1);
  });

  it('losing focus cancels a keyboard hold', () => {
    render(<HoldToCall />);
    fireEvent.keyDown(button(), { key: ' ' });
    advance(3_000);
    fireEvent.blur(button());
    advance(HOLD_MS);
    expect(dial).not.toHaveBeenCalled();
  });
});
