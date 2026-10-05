import { toast } from './toast';
import { uid } from '../model';
import { $, download, edit, plan, store, view3d } from './ctx';
import { button, checkbox, field } from './widgets';
import { getView, setView } from './layout';
import { addImage } from './persistence';

// Panneaux liés à la vue 3D : caméra, vues mémorisées, réglages de rendu.
// ---------- vues 3D mémorisées ----------
const SHOT_PX = 1600;
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Retrouve la prise de vue : niveau, rendu, soleil et caméra. */
function gotoShot(id: string): void {
  const shot = store.doc.shots.find((x) => x.id === id);
  if (!shot) return;
  if (getView() === '2d' || getView() === 'elev') setView('split');
  const st = store.doc.settings;
  Object.assign(st, { render: shot.render, showAllLevels: shot.showAllLevels, hour: shot.hour, date: shot.sun });
  plan.select(null);
  if (store.doc.levels.some((l) => l.id === shot.levelId)) store.levelId = shot.levelId;
  store.emit();
  view3d.setPose(shot.pos, shot.target);
}

let shotsSig = '';
export function renderShots(): void {
  const shots = store.doc.shots;
  const sig = JSON.stringify(shots.map((x) => [x.id, x.name, x.imageId, !!store.images[x.imageId]]));
  if (sig === shotsSig) return;
  shotsSig = sig;
  $('shots-count').textContent = shots.length ? `(${shots.length})` : '';
  const box = $('shots');
  box.className = 'shots';
  box.replaceChildren();
  for (const x of shots) {
    const card = document.createElement('div');
    card.className = 'shot';
    const b = document.createElement('button');
    b.title = 'Retrouver cette vue';
    const src = store.images[x.imageId];
    if (src) {
      const img = document.createElement('img');
      img.src = src;
      img.alt = '';
      b.append(img);
    }
    b.addEventListener('click', () => gotoShot(x.id));
    const name = document.createElement('input');
    name.type = 'text';
    name.value = x.name;
    name.title = 'Nom de la vue';
    name.addEventListener('change', () => name.value.trim() && edit(() => (x.name = name.value.trim())));
    const del = button('Supprimer', () => edit(() => store.removeShot(x.id)), 'del');
    card.append(b, name, del);
    box.append(card);
  }
}

// ---------- rendu 3D ----------
export function renderRenderProps(): void {
  const s = store.doc.settings;
  const set = (fn: () => void) => {
    fn();
    store.emit();
  };
  const [mm, dd] = s.date.split('-');
  const hour = field(
    `Heure : ${hourLabel(s.hour)}`,
    s.hour,
    (v) => {
      set(() => (s.hour = parseFloat(v)));
      hour.firstChild!.textContent = `Heure : ${hourLabel(s.hour)}`;
    },
    { range: [4, 22, 0.25], live: true },
  );
  $('render-props').replaceChildren(
    field('Affichage', s.render, (v) => set(() => (s.render = v as 'phases' | 'final')), {
      select: [
        ['phases', 'Phases des travaux'],
        ['final', 'Après travaux'],
      ],
    }),
    checkbox('Tous les niveaux', s.showAllLevels, (v) => set(() => (s.showAllLevels = v))),
    field(
      'Nord (°)',
      s.north,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n)) set(() => (s.north = ((n % 360) + 360) % 360));
      },
      { step: 5 },
    ),
    field(
      'Latitude (°)',
      s.latitude,
      (v) => {
        const n = parseFloat(v);
        if (isFinite(n) && Math.abs(n) <= 90) set(() => (s.latitude = n));
      },
      { step: 0.5 },
    ),
    field('Date', `2026-${mm}-${dd}`, (v) => v && set(() => (s.date = v.slice(5))), { date: true }),
    hour,
  );
}
const hourLabel = (h: number) => `${Math.floor(h)}h${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

export function initPanel3d(): void {
  view3d.onMode = (m) => {
    document
      .querySelectorAll<HTMLButtonElement>('#cam button[data-cam]')
      .forEach((b) => b.classList.toggle('active', b.dataset.cam === (m === 'walk' ? 'walk' : 'orbit')));
    $('walk-hint').hidden = m !== 'walk';
  };
  document.querySelectorAll<HTMLButtonElement>('#cam button[data-cam]').forEach((b) =>
    b.addEventListener('click', () => {
      const c = b.dataset.cam;
      if (c === 'walk') view3d.setMode('walk');
      else if (c === 'top') view3d.top();
      else view3d.fit();
    }),
  );

  $('cam-png').addEventListener('click', () => {
    const c = view3d.capture(2400);
    if (!c) return toast("La vue 3D n'est pas affichée.", 'error');
    download('vue-3d.png', c.toDataURL('image/png'));
  });

  $('cam-save').addEventListener('click', () => {
    const c = view3d.capture(SHOT_PX);
    if (!c) return toast("La vue 3D n'est pas affichée.", 'error');
    const id = addImage(c.toDataURL('image/jpeg', 0.9));
    const st = store.doc.settings;
    const { pos, target } = view3d.pose();
    edit(() => {
      store.doc.shots.push({
        id: uid(),
        name: `Vue ${store.doc.shots.length + 1}`,
        imageId: id,
        pos,
        target,
        levelId: store.level.id,
        render: st.render,
        showAllLevels: st.showAllLevels,
        hour: st.hour,
        sun: st.date,
        created: today(),
      });
    });
    $<HTMLDetailsElement>('shots-panel').open = true;
  });
}
