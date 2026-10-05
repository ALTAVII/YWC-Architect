import { desktop } from '../desktop';
import { removeSelection, rotate90 } from '../ops';
import { Tool } from '../plan2d';
import { plan, store, view3d } from './ctx';
import { openProject, saveProject } from './files';
import { act, doCopy, doDuplicate, doPaste } from './clipboard';

// Raccourcis clavier.
export function initKeyboard(): void {
  window.addEventListener('keydown', (e) => {
    if (view3d.capturesKeys || document.querySelector('dialog[open]')) return;
    const el = e.target as HTMLElement;
    if (el.tagName === 'INPUT' || el.tagName === 'SELECT' || el.tagName === 'TEXTAREA') return;
    plan.modifiers(e);
    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'z') {
        if (e.shiftKey) store.redo();
        else store.undo();
      } else if (k === 'y') store.redo();
      else if (k === 'c') doCopy();
      else if (k === 'x') {
        if (doCopy()) act((s) => removeSelection(store, s));
      } else if (k === 'v') doPaste();
      else if (k === 'd') doDuplicate();
      else if (k === 'a') plan.selectAll();
      else if (k === 's' && !desktop) saveProject();
      else if (k === 'o' && !desktop) openProject();
      else return;
      e.preventDefault();
      return;
    }
    if (plan.key(e)) {
      e.preventDefault();
      return;
    }
    if (e.key.toLowerCase() === 'r' && plan.selection.length) {
      act((s) => rotate90(store, s));
      return;
    }
    const map: Record<string, Tool> = {
      v: 'select',
      w: 'wall',
      d: 'door',
      f: 'window',
      c: 'dimension',
      s: 'section',
      p: 'photo',
      e: 'erase',
    };
    const t = map[e.key.toLowerCase()];
    if (t) plan.setTool(t);
  });
  window.addEventListener('keyup', (e) => plan.modifiers(e));
}
