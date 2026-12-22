const KEY = 'spherex-theme';
export type Theme = 'dark' | 'light';

export function getTheme(): Theme {
  try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch { return 'dark'; }
}

export function applyTheme(theme: Theme) {
  document.documentElement.classList.toggle('theme-light', theme === 'light');
  try { localStorage.setItem(KEY, theme); } catch { /* private mode */ }
}
