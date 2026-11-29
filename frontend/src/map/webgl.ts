let override: boolean | null = null;

/** Test hook: force WebGL availability (unit tests run in jsdom, which has no WebGL). */
export function setWebGLOverride(value: boolean | null): void {
  override = value;
}

export function hasWebGL(): boolean {
  if (override !== null) return override;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
