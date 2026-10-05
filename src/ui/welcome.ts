// Aide intégrée : écran d'accueil d'un projet vide et boîte des raccourcis.
import { $, plan, store } from './ctx';
import { openProject } from './files';

const welcome = $('welcome');
const helpDlg = $<HTMLDialogElement>('helpdlg');

/** L'écran d'accueil ne s'affiche que tant que le projet est vide. */
export function syncWelcome(): void {
  const empty = store.doc.levels.every((l) => !l.walls.length && !l.items.length && !l.background);
  welcome.hidden = !(empty && plan.tool === 'select');
}

export function showHelp(): void {
  if (!helpDlg.open) helpDlg.showModal();
}

export function initWelcome(): void {
  $('w-wall').addEventListener('click', () => plan.setTool('wall'));
  $('w-bg').addEventListener('click', () => $('bg-import').click());
  $('w-open').addEventListener('click', () => openProject());
  $('help').addEventListener('click', showHelp);
  window.addEventListener('keydown', (e) => {
    if (e.key !== '?' || document.querySelector('dialog[open]')) return;
    const t = (e.target as HTMLElement).tagName;
    if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return;
    e.preventDefault();
    showHelp();
  });
  plan.onTool = ((prev) => (t) => {
    prev(t);
    syncWelcome();
  })(plan.onTool);
}
