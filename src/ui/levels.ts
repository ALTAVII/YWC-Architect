import { sortedLevels } from '../model';
import { $, edit, esc, fmt, plan, store } from './ctx';
import { btns, button, field, positive } from './widgets';

// Liste des niveaux et leurs réglages.
export function renderLevels(): void {
  const list = $('levels');
  list.replaceChildren();
  for (const l of [...sortedLevels(store.doc)].reverse()) {
    const b = document.createElement('button');
    b.innerHTML = `<span>${esc(l.name)}</span><span>${l.elevation >= 0 ? '+' : ''}${fmt(l.elevation)} m</span>`;
    b.classList.toggle('active', l.id === store.level.id);
    b.addEventListener('click', () => {
      if (l.id === store.level.id) return;
      plan.select(null);
      store.setLevel(l.id);
    });
    list.append(b);
  }
  const l = store.level;
  const lp = $('level-props');
  lp.replaceChildren(
    field('Nom', l.name, (v) => v.trim() && edit(() => (l.name = v.trim())), { text: true }),
    field('Altitude du sol (m)', l.elevation, (v) => {
      const n = parseFloat(v);
      if (isFinite(n)) edit(() => (l.elevation = n));
    }),
    field('Hauteur sous plafond (m)', l.height, (v) => {
      const n = positive(v, 1);
      if (n === null) return;
      edit(() => {
        // les murs qui avaient la hauteur du niveau la suivent
        l.walls.forEach((w) => Math.abs(w.height - l.height) < 1e-6 && (w.height = n));
        l.height = n;
      });
    }),
  );
  if (store.doc.levels.length > 1) {
    lp.append(
      btns(
        button(
          'Supprimer ce niveau',
          () => {
            if (!confirm(`Supprimer le niveau « ${l.name} » et tout son contenu ? (annulable avec Ctrl+Z)`)) return;
            plan.select(null);
            edit(() => store.removeLevel(l.id));
          },
          'red',
        ),
      ),
    );
  }
  $('level-badge').textContent =
    store.doc.levels.length > 1 ? `${l.name} (${l.elevation >= 0 ? '+' : ''}${fmt(l.elevation)} m)` : '';
  $('level-badge').hidden = store.doc.levels.length < 2;
}
const nextLevelName = () => {
  const n = store.doc.levels.length;
  return n === 1 ? '1er étage' : `${n}e étage`;
};

export function initLevels(): void {
  $('level-add').addEventListener('click', () => {
    plan.select(null);
    edit(() => store.addLevel(nextLevelName()));
  });
  $('level-copy').addEventListener('click', () => {
    plan.select(null);
    const from = store.level;
    edit(() => store.addLevel(nextLevelName(), from));
  });
}
