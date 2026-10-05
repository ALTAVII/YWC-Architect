// Thème clair / sombre / automatique (suit le système), et volet latéral repliable.
import { $ } from './ctx';
import { icon } from './icons';

const THEME_KEY = 'ywc-architect:theme';
const SIDE_KEY = 'ywc-architect:side-hidden';
type Theme = 'auto' | 'light' | 'dark';

const NEXT: Record<Theme, Theme> = { auto: 'light', light: 'dark', dark: 'auto' };
const LABEL: Record<Theme, string> = { auto: 'Thème : automatique', light: 'Thème : clair', dark: 'Thème : sombre' };
const ICON: Record<Theme, string> = { auto: 'contrast', light: 'sun', dark: 'moon' };

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string | null): void => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* stockage indisponible */
  }
};

function applyTheme(t: Theme): void {
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
  const b = $('theme');
  b.innerHTML = icon(ICON[t]);
  b.title = `${LABEL[t]} (cliquer pour changer)`;
  b.setAttribute('aria-label', LABEL[t]);
}

function applySide(hidden: boolean): void {
  $('main').classList.toggle('side-hidden', hidden);
  const b = $('side-toggle');
  b.setAttribute('aria-pressed', String(!hidden));
  b.classList.toggle('active', !hidden);
  b.title = hidden ? 'Afficher le panneau latéral' : 'Masquer le panneau latéral';
}

export function initTheme(): void {
  const stored = read(THEME_KEY);
  let theme: Theme = stored === 'light' || stored === 'dark' ? stored : 'auto';
  applyTheme(theme);
  $('theme').addEventListener('click', () => {
    theme = NEXT[theme];
    write(THEME_KEY, theme === 'auto' ? null : theme);
    applyTheme(theme);
  });

  let hidden = read(SIDE_KEY) === '1';
  applySide(hidden);
  $('side-toggle').addEventListener('click', () => {
    hidden = !hidden;
    write(SIDE_KEY, hidden ? '1' : null);
    applySide(hidden);
  });
}
