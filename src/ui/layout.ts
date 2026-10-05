// Disposition de la fenêtre : plan seul, 3D seule, élévations ou les deux côte à côte.
import { $ } from './ctx';

let view = 'split';
const listeners: Array<() => void> = [];

export const getView = (): string => view;

/** `fn` est appelée à chaque changement de disposition. */
export function onViewChange(fn: () => void): void {
  listeners.push(fn);
}

export function setView(v: string): void {
  view = v;
  $('main').className = v === 'split' ? 'split' : `v${v}`;
  document.querySelectorAll<HTMLButtonElement>('#views button').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === v);
    b.setAttribute('aria-pressed', String(b.dataset.view === v));
  });
  listeners.forEach((fn) => fn());
}

export function initLayout(): void {
  document
    .querySelectorAll<HTMLButtonElement>('#views button')
    .forEach((b) => b.addEventListener('click', () => setView(b.dataset.view!)));
}
