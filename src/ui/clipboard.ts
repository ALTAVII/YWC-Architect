import { clampOpening } from '../model';
import { Clip, SelItem, copy, paste } from '../ops';
import { plan, store } from './ctx';

// Presse-papiers (copier, coller, dupliquer) et opérations sur la sélection.
let clip: Clip | null = null;
let pasteCount = 0;

export function doCopy(): boolean {
  const c = copy(store, plan.selection);
  if (!c) return false;
  clip = c;
  pasteCount = 0;
  return true;
}
export function doPaste(): void {
  if (!clip) return;
  // même niveau : décalé pour être visible ; autre niveau : à l'aplomb (empiler les étages)
  const off = clip.levelId === store.level.id ? 0.5 * ++pasteCount : 0;
  store.checkpoint();
  const sel = paste(store, clip, off, off);
  store.emit();
  plan.select(sel);
}
export function doDuplicate(): void {
  if (!doCopy()) return;
  doPaste();
}
export function act(fn: (sel: SelItem[]) => void): void {
  if (!plan.selection.length) return;
  store.checkpoint();
  fn(plan.selection);
  store.level.openings.forEach((o) => {
    const w = store.wall(o.wallId);
    if (w) clampOpening(w, o);
  });
  store.emit();
}
