import { describe, expect, it } from 'vitest';
import { DEFAULT_ATRAPOS_URL, atraposUrl } from './config';

describe('atraposUrl', () => {
  it('uses the default when unset', () => {
    expect(atraposUrl(undefined)).toBe(DEFAULT_ATRAPOS_URL);
  });

  it('uses a configured http(s) URL', () => {
    expect(atraposUrl(' https://atrapos.example.org/app ')).toBe('https://atrapos.example.org/app');
  });

  it('hides the link when set to an empty value', () => {
    expect(atraposUrl('')).toBeNull();
    expect(atraposUrl('  ')).toBeNull();
  });

  it('falls back to the default for invalid or non-http values', () => {
    expect(atraposUrl('not a url')).toBe(DEFAULT_ATRAPOS_URL);
    expect(atraposUrl('javascript:alert(1)')).toBe(DEFAULT_ATRAPOS_URL);
  });
});
