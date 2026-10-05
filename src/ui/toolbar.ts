import { catalogEntry } from '../catalog';
import { AutoDims } from '../model';
import { Tool } from '../plan2d';
import { $, plan, store, view3d } from './ctx';
import { renderLibrary } from './library';

// Barre d'outils : outils de dessin, grille, magnétisme, cotes automatiques, annuler/rétablir.
const hints: Record<Tool, string> = {
  select:
    'Clic : sélectionner · Maj+clic / glisser dans le vide : sélection multiple · glisser : déplacer · flèches : décaler · Ctrl+C/V/D : copier/coller/dupliquer · R : pivoter · clic droit : déplacer la vue',
  wall: 'Clic : poser un point · Maj : angle droit · taper une longueur (cm, ou en m avec « . ») puis Entrée · double-clic / Échap : terminer · Alt : sans magnétisme',
  door: 'Cliquez sur un mur pour poser une porte',
  window: 'Cliquez sur un mur pour poser une fenêtre',
  dimension:
    'Cote : clic sur 2 points (les faces des murs sont accrochées), puis clic pour placer la ligne de cote · Échap : annuler',
  section:
    'Coupe : cliquez les 2 extrémités du trait de coupe, puis un 3e clic du côté à regarder · Maj : angle droit · Échap : annuler',
  photo:
    "Photo : cliquez à l'endroit où la photo a été prise, puis choisissez une ou plusieurs photos · Échap : terminer",
  item: "Clic : poser l'objet (les objets muraux se plaquent contre les murs) · R : tourner de 90° · Échap : terminer",
  erase: 'Cliquez sur un élément pour le supprimer',
  calibrate: "Calibrage : cliquez deux points dont vous connaissez la distance réelle sur l'image",
  bgmove: "Glissez pour déplacer l'image de fond · Échap : terminer",
};

/** état d'un bouton à bascule : classe visuelle + aria-pressed pour les lecteurs d'écran */
export function setPressed(b: HTMLElement, on: boolean): void {
  b.classList.toggle('active', on);
  b.setAttribute('aria-pressed', String(on));
}

const autoSel = $<HTMLSelectElement>('autodims');

export function initToolbar(): void {
  setPressed($('magnet'), plan.magnet);
  plan.onTool = (t) => {
    document.querySelectorAll<HTMLButtonElement>('#tools button').forEach((b) => setPressed(b, b.dataset.tool === t));
    $('hint').textContent = t === 'item' ? `${catalogEntry(plan.itemType).label} — ${hints.item}` : hints[t];
    renderLibrary();
  };
  document
    .querySelectorAll<HTMLButtonElement>('#tools button')
    .forEach((b) => b.addEventListener('click', () => plan.setTool(b.dataset.tool as Tool)));

  $<HTMLSelectElement>('grid').addEventListener('change', (e) => {
    plan.gridStep = parseFloat((e.target as HTMLSelectElement).value);
    plan.invalidate();
  });
  $('magnet').addEventListener('click', () => {
    plan.magnet = !plan.magnet;
    setPressed($('magnet'), plan.magnet);
  });
  autoSel.addEventListener('change', () => {
    store.doc.settings.autoDims = autoSel.value as AutoDims;
    store.emit();
  });
  $('undo').addEventListener('click', () => store.undo());
  $('redo').addEventListener('click', () => store.redo());
  $('fit').addEventListener('click', () => {
    plan.fit();
    view3d.fit();
  });
}

/** Met la barre d'outils en accord avec le document (cotes automatiques, annuler/rétablir). */
export function syncToolbar(): void {
  autoSel.value = store.doc.settings.autoDims;
  $<HTMLButtonElement>('undo').disabled = !store.canUndo;
  $<HTMLButtonElement>('redo').disabled = !store.canRedo;
}
