// Séparateur glissable entre le plan et la 3D (ou le volet des coupes) ; double-clic : retour à 50/50.
import { $ } from './ctx';

const KEY = 'ywc-architect:split';
const MIN = 0.2;

function apply(ratio: number): void {
  const main = $('main');
  main.style.setProperty('--c1', `${ratio}fr`);
  main.style.setProperty('--c2', `${1 - ratio}fr`);
}

export function initSplitter(): void {
  const main = $('main');
  try {
    const saved = parseFloat(localStorage.getItem(KEY) ?? '');
    if (saved >= MIN && saved <= 1 - MIN) apply(saved);
  } catch {
    /* stockage indisponible */
  }
  for (const pane of [$('pane3d'), $('paneElev')]) {
    const bar = document.createElement('div');
    bar.className = 'splitter';
    bar.setAttribute('role', 'separator');
    bar.setAttribute('aria-orientation', 'vertical');
    bar.title = 'Glisser pour redimensionner · double-clic : 50/50';
    pane.append(bar);
    bar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      const rect = main.getBoundingClientRect();
      const side = $('side').getBoundingClientRect().width;
      const width = rect.width - side;
      const move = (ev: PointerEvent) => {
        const ratio = Math.min(1 - MIN, Math.max(MIN, (ev.clientX - rect.left) / width));
        apply(ratio);
      };
      const up = () => {
        bar.removeEventListener('pointermove', move);
        bar.removeEventListener('pointerup', up);
        try {
          localStorage.setItem(KEY, main.style.getPropertyValue('--c1').replace('fr', ''));
        } catch {
          /* ignore */
        }
      };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
    });
    bar.addEventListener('dblclick', () => {
      apply(0.5);
      try {
        localStorage.removeItem(KEY);
      } catch {
        /* ignore */
      }
    });
  }
}
