/** Starts a phone call to the European emergency number. Isolated so tests can intercept it. */
export function dialEmergency(): void {
  window.location.href = 'tel:112';
}

/** Short haptic cue where the device supports it (Android Chrome; iOS ignores it). */
export function vibrate(pattern: number | number[]): void {
  try {
    navigator.vibrate(pattern);
  } catch {
    // unsupported: no haptics
  }
}
