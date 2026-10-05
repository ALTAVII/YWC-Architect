// Pont vers l'application de bureau (electron/preload.cjs) ; absent dans le navigateur.

export interface DesktopFile {
  path: string;
  text: string;
}

export interface DesktopApi {
  /** boîte « Ouvrir » ; null si annulée */
  open(): Promise<DesktopFile | null>;
  /** enregistre (boîte « Enregistrer sous » si pas de chemin ou saveAs) ; retourne le chemin, ou null si annulé */
  save(text: string, path: string | null, saveAs: boolean, name?: string): Promise<string | null>;
  setDirty(dirty: boolean): void;
  /** ferme la fenêtre sans redemander */
  close(): void;
  /** la page est prête à recevoir un fichier passé au lancement */
  ready(): void;
  onMenu(fn: (cmd: string) => void): void;
  onOpenFile(fn: (file: DesktopFile) => void): void;
}

export const desktop: DesktopApi | undefined = (window as unknown as { desktop?: DesktopApi }).desktop;
