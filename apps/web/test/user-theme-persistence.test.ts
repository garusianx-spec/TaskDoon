import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME, parseThemeConfig, themeConfigFromUser } from '@/lib/theme';

describe('dashboard default theme and per-user preferences', () => {
  it('defaults to light mode and indigo accent instead of system', () => {
    expect(DEFAULT_THEME).toEqual({ mode: 'light', accent: 'indigo' });
    expect(parseThemeConfig(null)).toEqual({ mode: 'light', accent: 'indigo' });
    expect(parseThemeConfig('not-json')).toEqual({ mode: 'light', accent: 'indigo' });
  });

  it('resolves saved user theme preferences and falls back to light + indigo when unset', () => {
    expect(themeConfigFromUser({ themeMode: null, themeAccent: null })).toEqual({
      mode: 'light',
      accent: 'indigo',
    });
    expect(themeConfigFromUser({ themeMode: 'dark', themeAccent: 'teal' })).toEqual({
      mode: 'dark',
      accent: 'teal',
    });
    expect(themeConfigFromUser({ themeMode: 'dark', themeAccent: null })).toEqual({
      mode: 'dark',
      accent: 'indigo',
    });
  });
});
