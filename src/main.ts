// Point d'entrée : assemble les panneaux (voir src/ui/) et les rafraîchit à chaque modification du document.
import { desktop } from './desktop';
import { initBackground, renderBackground } from './ui/background';
import { initIcons } from './ui/icons';
import { $, plan, store, view3d } from './ui/ctx';
import { initElev, followSelection, refreshElev } from './ui/elev';
import { initFiles, updateTitle } from './ui/files';
import { initKeyboard } from './ui/keyboard';
import { initLayout, setView } from './ui/layout';
import { initLevels, renderLevels } from './ui/levels';
import { initLibrary } from './ui/library';
import { initPanel3d, renderRenderProps, renderShots } from './ui/panel3d';
import { initPdf } from './ui/pdf';
import { initPersistence } from './ui/persistence';
import { initPhotos, renderPhotos } from './ui/photos';
import { props, renderProps } from './ui/props';
import { renderSummary } from './ui/summary';
import { initSplitter } from './ui/splitter';
import { initTheme } from './ui/theme';
import { initToolbar, syncToolbar } from './ui/toolbar';
import { initWelcome, syncWelcome } from './ui/welcome';

function refresh(): void {
  // ne pas reconstruire un panneau pendant la saisie dans un de ses champs
  const busy = (el: HTMLElement) => el.contains(document.activeElement) && document.activeElement !== document.body;
  if (!busy(props)) renderProps();
  if (!busy($('level-props'))) renderLevels();
  if (!busy($('bg-props'))) renderBackground();
  if (!busy($('render-props'))) renderRenderProps();
  renderSummary();
  renderPhotos();
  renderShots();
  refreshElev();
  syncToolbar();
  syncWelcome();
}

// L'ordre compte : le plan est restauré avant que les panneaux ne le lisent,
// et `refresh` est abonné en dernier (après la sauvegarde auto et le titre de la fenêtre).
initPersistence();
store.emit();
plan.fit();
view3d.fit();

initIcons();
initTheme();
initToolbar();
initLayout();
initFiles();
initPanel3d();
initPdf();
initKeyboard();
initPhotos(refresh);
initElev();
initLevels();
initLibrary();
initBackground();
initSplitter();
initWelcome(); // après initToolbar : complète plan.onTool

store.subscribe(refresh);
plan.onSelect = () => {
  renderProps();
  renderPhotos();
  followSelection();
};
plan.setTool('select');
setView('split');
refresh();
updateTitle();
desktop?.ready();
