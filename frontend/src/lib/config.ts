/** Default link to the atrapos route/POI manager; override with VITE_ATRAPOS_URL at build time. */
export const DEFAULT_ATRAPOS_URL = 'https://atrapos-1mgb.onrender.com/';

/**
 * The atrapos link, or `null` to hide it. An unset variable uses the default; an empty one hides
 * the link; anything that is not an absolute http(s) URL is ignored and falls back to the default.
 */
export function atraposUrl(
  raw: string | undefined = import.meta.env.VITE_ATRAPOS_URL,
): string | null {
  if (raw === undefined) return DEFAULT_ATRAPOS_URL;
  const value = raw.trim();
  if (value === '') return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : DEFAULT_ATRAPOS_URL;
  } catch {
    return DEFAULT_ATRAPOS_URL;
  }
}
