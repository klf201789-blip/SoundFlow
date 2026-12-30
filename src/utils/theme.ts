import type { ThemeMode } from '../types/soundflow';

export const DEFAULT_THEME: ThemeMode = 'light';

export function resolveTheme(value: unknown): ThemeMode {
  switch (value) {
    case 'light':
    case 'dark':
    case 'glass-light':
    case 'glass-dark':
      return value;
    default:
      return DEFAULT_THEME;
  }
}
