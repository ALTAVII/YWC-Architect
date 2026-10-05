// Objets partagés par tous les panneaux : le document, la vue 2D, la vue 3D et quelques utilitaires.
import { Store } from '../model';
import { Plan2D } from '../plan2d';
import { LazyView3D } from './lazy3d';

export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export const store = new Store();
export const plan = new Plan2D($<HTMLCanvasElement>('plan'), store);
export const view3d = new LazyView3D($('pane3d'), store);

export const esc = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (n: number, d = 2) => n.toFixed(d);

/** Applique une modification annulable puis rafraîchit tout. */
export function edit(fn: () => void): void {
  store.checkpoint();
  fn();
  store.emit();
}

export function download(name: string, href: string): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.click();
}
