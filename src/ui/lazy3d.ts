// La vue 3D (three.js, ~500 ko) est chargée en arrière-plan : le plan 2D est utilisable tout de suite.
// Les appels faits avant la fin du chargement sont mis en attente, puis rejoués dans l'ordre.
import type { Store } from '../model';
import type { CamMode, View3D } from '../view3d';

type Pose = ReturnType<View3D['pose']>;

export class LazyView3D {
  /** appelé quand le mode de caméra change */
  onMode: (m: CamMode) => void = () => {};

  private real: View3D | null = null;
  private pending: Array<(v: View3D) => void> = [];

  constructor(host: HTMLElement, store: Store) {
    import('../view3d').then(({ View3D }) => {
      const v = new View3D(host, store);
      v.onMode = (m) => this.onMode(m);
      this.real = v;
      this.pending.forEach((fn) => fn(v));
      this.pending = [];
    });
  }

  private run(fn: (v: View3D) => void): void {
    if (this.real) fn(this.real);
    else this.pending.push(fn);
  }

  get capturesKeys(): boolean {
    return this.real?.capturesKeys ?? false;
  }

  fit(): void {
    this.run((v) => v.fit());
  }

  top(): void {
    this.run((v) => v.top());
  }

  setMode(m: CamMode): void {
    this.run((v) => v.setMode(m));
  }

  setPose(pos: Pose['pos'], target: Pose['target']): void {
    this.run((v) => v.setPose(pos, target));
  }

  pose(): Pose {
    return this.real?.pose() ?? { pos: [0, 0, 0], target: [0, 0, 0] };
  }

  /** null tant que la vue n'est pas prête ou pas affichée */
  capture(width: number): HTMLCanvasElement | null {
    return this.real?.capture(width) ?? null;
  }
}
