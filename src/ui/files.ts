import { DesktopFile, desktop } from '../desktop';
import { FormatError } from '../model';
import { $, download, plan, store, view3d } from './ctx';
import { cleanImages, storeImages } from './persistence';
import { toast } from './toast';

// Dans l'application de bureau, le projet est un fichier sur le disque (titre, « • » si modifié) ;
// dans le navigateur, « Enregistrer » télécharge le projet.
const FILE_KEY = 'ywc-architect:file';
const SAVED_KEY = 'ywc-architect:saved';
let filePath: string | null = null;
let savedJson = '';
// comparaison mise en cache par version du document (pas de resérialisation à chaque lecture)
let dirtyVersion = -1;
let dirtyValue = false;
export const isDirty = (): boolean => {
  if (dirtyVersion !== store.version) {
    dirtyVersion = store.version;
    dirtyValue = JSON.stringify(store.doc) !== savedJson;
  }
  return dirtyValue;
};

const pill = $('save-state');

export function updateTitle(): void {
  if (!desktop) return;
  const dirty = isDirty();
  pill.hidden = false;
  pill.textContent = dirty ? 'Non enregistré' : 'Enregistré';
  pill.classList.toggle('dirty', dirty);
  const name = filePath ? filePath.split(/[\\/]/).pop() : 'Sans titre';
  document.title = `${dirty ? '• ' : ''}${name} — YWC Architect`;
  desktop.setDirty(dirty);
}

/** Le document affiché correspond au fichier `path` (null : nouveau projet pas encore enregistré). */
function markSaved(path: string | null): void {
  filePath = path;
  savedJson = JSON.stringify(store.doc);
  dirtyVersion = -1;
  try {
    if (path) localStorage.setItem(FILE_KEY, path);
    else localStorage.removeItem(FILE_KEY);
    localStorage.setItem(SAVED_KEY, savedJson);
  } catch {
    /* ignore */
  }
  updateTitle();
}

function loadProject(text: string): boolean {
  try {
    const raw = JSON.parse(text);
    if (!Array.isArray(raw.levels) && !Array.isArray(raw.walls)) throw new Error('format');
    plan.select(null);
    const images = cleanImages(raw.images);
    store.load(raw, images);
    storeImages(images);
    plan.fit();
    view3d.fit();
    return true;
  } catch (e) {
    toast(e instanceof FormatError ? e.message : 'Fichier de projet invalide.', 'error');
    return false;
  }
}

export const discardChanges = () =>
  !isDirty() || confirm('Le projet en cours a des modifications non enregistrées. Continuer quand même ?');

export async function saveProject(saveAs = false): Promise<boolean> {
  if (!desktop) {
    const url = URL.createObjectURL(new Blob([store.serialize()], { type: 'application/json' }));
    download('projet.json', url);
    URL.revokeObjectURL(url);
    toast('Projet téléchargé (projet.json)', 'success');
    return true;
  }
  try {
    const p = await desktop.save(store.serialize(), filePath, saveAs, 'projet');
    if (!p) return false;
    markSaved(p);
    toast('Projet enregistré', 'success');
    return true;
  } catch (e) {
    toast(`Enregistrement impossible : ${(e as Error).message}`, 'error');
    return false;
  }
}

export async function openProject(): Promise<void> {
  if (!desktop) {
    $<HTMLInputElement>('file').click();
    return;
  }
  if (!discardChanges()) return;
  openDesktopFile(await desktop.open());
}

function openDesktopFile(f: DesktopFile | null): void {
  if (f && loadProject(f.text)) markSaved(f.path);
}

/** Branche les boutons et menus de fichier ; à appeler après la restauration du plan. */
export function initFiles(): void {
  savedJson = JSON.stringify(store.doc);
  if (!desktop) {
    pill.hidden = false;
    pill.textContent = 'Sauvegarde auto';
    pill.title = 'Le plan est conservé dans ce navigateur ; « Enregistrer » télécharge un fichier .json';
  }
  if (desktop) {
    try {
      filePath = localStorage.getItem(FILE_KEY);
      savedJson = localStorage.getItem(SAVED_KEY) ?? savedJson;
    } catch {
      /* stockage indisponible */
    }
    store.subscribe(updateTitle);
  }

  $('new').addEventListener('click', () => {
    const empty = store.doc.levels.every((l) => !l.walls.length && !l.items.length);
    if (desktop ? discardChanges() : empty || confirm('Effacer tout le projet ? (annulable avec Ctrl+Z)')) {
      plan.select(null);
      store.load({});
      if (desktop) markSaved(null);
    }
  });
  $('save').addEventListener('click', () => saveProject());
  $('png').addEventListener('click', () => download('plan.png', plan.png()));
  $('open').addEventListener('click', () => openProject());
  $<HTMLInputElement>('file').addEventListener('change', async (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    if (f) loadProject(await f.text());
    input.value = '';
  });

  if (desktop) {
    desktop.onMenu((cmd) => {
      if (cmd === 'new') $('new').click();
      else if (cmd === 'open') openProject();
      else if (cmd === 'save') saveProject();
      else if (cmd === 'saveAs') saveProject(true);
      else if (cmd === 'pdf') $('pdf').click();
      else if (cmd === 'png') $('png').click();
      else if (cmd === 'save-and-close') saveProject().then((ok) => ok && desktop!.close());
    });
    desktop.onOpenFile((f) => discardChanges() && openDesktopFile(f));
  }
}
