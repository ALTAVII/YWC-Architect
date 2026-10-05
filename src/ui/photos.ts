import { toast } from './toast';
import { Photo, Pt, photoNumbers } from '../model';
import { PhotoFile, loadImage, readPhoto } from '../photos';
import { roomAt, roomsOf } from '../rooms';
import { $, edit, plan, store } from './ctx';
import { addImage } from './persistence';

// Photos de l'existant : ajout, vignettes, liste par pièce et visionneuse.
/** reconstruit l'interface quand une vignette est prête */
let requestRefresh: () => void = () => {};
const photoFile = $<HTMLInputElement>('photo-file');
let photoMode: { kind: 'add'; at: Pt } | { kind: 'replace'; id: string } | null = null;

export function pickPhotos(mode: NonNullable<typeof photoMode>, multiple = true): void {
  photoMode = mode;
  photoFile.multiple = multiple;
  photoFile.click();
}
/** Vignettes (480 px) calculées une fois par image : l'image entière est trop lourde à réafficher. */
const thumbs3 = new Map<string, string>();
const pendingThumbs = new Set<string>();
export function thumbOf(imageId: string): string | undefined {
  const t = thumbs3.get(imageId);
  if (t) return t;
  const src = store.images[imageId];
  if (!src || pendingThumbs.has(imageId)) return undefined;
  pendingThumbs.add(imageId);
  loadImage(src)
    .then((img) => {
      const k = Math.min(1, 480 / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.naturalWidth * k));
      c.height = Math.max(1, Math.round(img.naturalHeight * k));
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      thumbs3.set(imageId, c.toDataURL('image/jpeg', 0.8));
      photosSig = '';
      requestRefresh();
    })
    .catch(() => {})
    .finally(() => pendingThumbs.delete(imageId));
  return undefined;
}

export function photoGrid(list: Photo[]): HTMLElement {
  const nums = photoNumbers(store.doc);
  const grid = document.createElement('div');
  grid.className = 'photos';
  for (const ph of list) {
    const b = document.createElement('button');
    b.title = `${ph.caption || `Photo ${nums.get(ph.id)}`} — double-clic pour agrandir`;
    const t = thumbOf(ph.imageId);
    if (t) {
      const img = document.createElement('img');
      img.src = t;
      img.alt = '';
      b.append(img);
    }
    const n = document.createElement('span');
    n.className = 'num';
    n.textContent = String(nums.get(ph.id) ?? '');
    b.append(n);
    b.classList.toggle('active', plan.isSelected('photo', ph.id));
    b.addEventListener('click', () => plan.select({ kind: 'photo', id: ph.id }));
    b.addEventListener('dblclick', () => openPhoto(ph.id));
    grid.append(b);
  }
  return grid;
}

let photosSig = '';
export function renderPhotos(): void {
  const level = store.level;
  const rooms = roomsOf(store);
  const groups = new Map<string, Photo[]>();
  for (const ph of level.photos) {
    const r = roomAt(rooms, ph.p);
    const name = r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : 'Hors pièce';
    groups.set(name, [...(groups.get(name) ?? []), ph]);
  }
  const sig = JSON.stringify([
    [...groups].map(([n, l]) => [n, l.map((p) => p.id + p.caption + p.imageId)]),
    plan.selection,
    level.id,
    thumbs3.size,
    level.photos.filter((ph) => store.images[ph.imageId]).length,
  ]);
  if (sig === photosSig) return;
  photosSig = sig;
  $('photos-count').textContent = level.photos.length ? `(${level.photos.length})` : '';
  const box = $('photos');
  box.replaceChildren();
  for (const [name, list] of groups) {
    const h = document.createElement('h4');
    h.textContent = name;
    box.append(h, photoGrid(list));
  }
}

// visionneuse
const photoDlg = $<HTMLDialogElement>('photodlg');
let viewer: { ids: string[]; i: number } | null = null;
export function openPhoto(id: string): void {
  const ids = store.level.photos.map((p) => p.id);
  viewer = { ids, i: Math.max(0, ids.indexOf(id)) };
  showPhoto();
  if (!photoDlg.open) photoDlg.showModal();
}
function showPhoto(): void {
  if (!viewer) return;
  const ph = store.photo(viewer.ids[viewer.i]);
  if (!ph) return;
  const rooms = roomsOf(store);
  const r = roomAt(rooms, ph.p);
  const date = ph.date ? new Date(`${ph.date}T12:00:00`).toLocaleDateString('fr-FR') : '';
  $<HTMLImageElement>('photo-img').src = store.images[ph.imageId] ?? '';
  $('photo-title').textContent = [
    `Photo ${photoNumbers(store.doc).get(ph.id)}`,
    r ? r.name || `Pièce ${rooms.indexOf(r) + 1}` : '',
    date,
  ]
    .filter(Boolean)
    .join(' — ');
  $('photo-caption').textContent = ph.caption;
  $<HTMLButtonElement>('photo-prev').disabled = viewer.i <= 0;
  $<HTMLButtonElement>('photo-next').disabled = viewer.i >= viewer.ids.length - 1;
}
const stepPhoto = (d: number) => {
  if (!viewer) return;
  viewer.i = Math.min(viewer.ids.length - 1, Math.max(0, viewer.i + d));
  showPhoto();
  plan.select({ kind: 'photo', id: viewer.ids[viewer.i] });
};

export function initPhotos(refresh: () => void): void {
  requestRefresh = refresh;
  plan.onPhoto = (p) => pickPhotos({ kind: 'add', at: p });
  $('photos-add').addEventListener('click', () => plan.setTool('photo'));

  photoFile.addEventListener('change', async () => {
    const files = Array.from(photoFile.files ?? []);
    photoFile.value = '';
    const mode = photoMode;
    photoMode = null;
    if (!files.length || !mode) return;
    const read: PhotoFile[] = [];
    for (const f of files) {
      try {
        read.push(await readPhoto(f));
      } catch {
        /* fichier ignoré */
      }
    }
    if (!read.length) {
      toast(
        'Ces fichiers ne sont pas des images lisibles par le navigateur (formats acceptés : JPEG, PNG, WebP…).',
        'error',
      );
      return;
    }
    if (mode.kind === 'replace') {
      const ph = store.photo(mode.id);
      if (!ph) return;
      edit(() => {
        ph.imageId = addImage(read[0].dataUrl);
        if (read[0].date) ph.date = read[0].date;
      });
      return;
    }
    store.checkpoint();
    // plusieurs photos au même endroit : repères alignés
    const ids = read.map(
      (r, i) => store.addPhoto({ x: mode.at.x + i * 0.45, y: mode.at.y }, addImage(r.dataUrl), { date: r.date }).id,
    );
    store.emit();
    plan.setTool('select');
    plan.select({ kind: 'photo', id: ids[0] });
    $<HTMLDetailsElement>('photos-panel').open = true;
  });

  $('photo-prev').addEventListener('click', () => stepPhoto(-1));
  $('photo-next').addEventListener('click', () => stepPhoto(1));
  $('photo-close').addEventListener('click', () => photoDlg.close());
  photoDlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') stepPhoto(-1);
    else if (e.key === 'ArrowRight') stepPhoto(1);
  });
  photoDlg.addEventListener('click', (e) => e.target === photoDlg && photoDlg.close());
}
