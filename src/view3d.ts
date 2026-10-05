import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { buildItem, mat } from './furniture3d';
import { setEnvironment } from './materials3d';
import { onModelsReady } from './models3d';
import { DEFAULT_WALL, FloorMaterial, floorById } from './materials';
import {
  Item,
  Level,
  Pt,
  SLAB,
  Store,
  Wall,
  itemCorners,
  sortedLevels,
  statusOf,
  wallDir,
  wallExtents,
  wallLength,
} from './model';
import { Room, computeRooms, pointInPoly, roomsFor } from './rooms';
import { sunDirection } from './sun';

const demolishMat = new THREE.MeshStandardMaterial({
  color: 0xf2c230,
  transparent: true,
  opacity: 0.55,
  roughness: 0.9,
});
const newMat = new THREE.MeshStandardMaterial({ color: 0xe58b84, roughness: 0.9 });
const doorMat = new THREE.MeshStandardMaterial({ color: 0x8b5e3c, roughness: 0.6 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f4, roughness: 0.5 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0x9cc9ef, transparent: true, opacity: 0.3, roughness: 0.05 });
const slabMat = new THREE.MeshStandardMaterial({ color: 0xbdb8ae, roughness: 1 });
const plainFloor = new THREE.MeshStandardMaterial({ color: 0xd8d4cc, roughness: 0.95 });

export type CamMode = 'orbit' | 'walk';

const EYE = 1.6;
const RADIUS = 0.25;

export class View3D {
  mode: CamMode = 'orbit';
  /** appelé quand le mode change (pour mettre à jour les boutons) */
  onMode: (m: CamMode) => void = () => {};

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.05, 500);
  private controls: OrbitControls;
  private walk: PointerLockControls;
  private content = new THREE.Group();
  private sun = new THREE.DirectionalLight(0xffffff, 1.6);
  private hemi = new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.1);
  private hadWalls = false;
  private keys = new Set<string>();
  private clock = new THREE.Clock();
  private floorTextures = new Map<string, THREE.MeshStandardMaterial>();

  constructor(
    private host: HTMLElement,
    private store: Store,
  ) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);

    // reflets d'ambiance pour les matières réalistes des modèles (cuir, bois verni, miroirs)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    setEnvironment(pmrem.fromScene(new RoomEnvironment(), 0.04).texture);
    pmrem.dispose();

    this.scene.background = new THREE.Color(0xdfe7ef);
    this.scene.add(this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0005;
    this.scene.add(this.sun, this.sun.target);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400),
      new THREE.MeshStandardMaterial({ color: 0xc9d2bf, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.01;
    ground.receiveShadow = true;
    this.scene.add(ground);
    const grid = new THREE.GridHelper(200, 200, 0xa7ae9c, 0xb7bdac);
    grid.position.y = -0.005;
    this.scene.add(grid, this.content);

    this.camera.position.set(8, 9, 10);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.02;

    this.walk = new PointerLockControls(this.camera, this.renderer.domElement);
    this.renderer.domElement.addEventListener('click', () => {
      if (this.mode === 'walk' && !this.walk.isLocked) this.walk.lock();
    });
    window.addEventListener('keydown', (e) => this.walk.isLocked && this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    this.walk.addEventListener('unlock', () => this.keys.clear());

    new ResizeObserver(() => this.resize()).observe(host);
    store.subscribe(() => this.rebuild());
    // un modèle vient d'arriver : on redessine une seule fois par image, même s'il en arrive plusieurs
    let queued = false;
    onModelsReady(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        this.rebuild();
      });
    });
    this.rebuild();

    const loop = () => {
      const dt = Math.min(0.05, this.clock.getDelta());
      if (this.mode === 'walk') this.stepWalk(dt);
      else this.controls.update();
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    loop();
  }

  /** Le clavier est capturé pendant la visite (les raccourcis du plan sont ignorés). */
  get capturesKeys(): boolean {
    return this.walk.isLocked;
  }

  private visibleLevels(): Level[] {
    const cur = this.store.level;
    const all = sortedLevels(this.store.doc);
    return this.store.doc.settings.showAllLevels ? all : all.filter((l) => l.elevation <= cur.elevation);
  }

  private bounds(): { cx: number; cz: number; size: number } | null {
    const pts = this.visibleLevels().flatMap((l) => l.walls.flatMap((w) => [w.a, w.b]));
    if (!pts.length) return null;
    const xs = pts.map((p) => p.x);
    const zs = pts.map((p) => p.y);
    return {
      cx: (Math.min(...xs) + Math.max(...xs)) / 2,
      cz: (Math.min(...zs) + Math.max(...zs)) / 2,
      size: Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 3),
    };
  }

  fit(): void {
    this.setMode('orbit');
    const b = this.bounds();
    if (!b) return;
    const y = this.store.level.elevation;
    this.controls.target.set(b.cx, y + 1, b.cz);
    this.camera.position.set(b.cx + b.size * 0.9, y + b.size * 0.9 + 2, b.cz + b.size * 1.1);
  }

  /** Position de la caméra et point regardé (en visite, 3 m devant). */
  pose(): { pos: [number, number, number]; target: [number, number, number] } {
    const p = this.camera.position;
    let t = this.controls.target.clone();
    if (this.mode === 'walk') {
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      t = p.clone().addScaledVector(dir, 3);
    }
    const r = (v: number) => Math.round(v * 1000) / 1000;
    return { pos: [r(p.x), r(p.y), r(p.z)], target: [r(t.x), r(t.y), r(t.z)] };
  }

  setPose(pos: [number, number, number], target: [number, number, number]): void {
    this.setMode('orbit');
    this.camera.position.set(...pos);
    this.controls.target.set(...target);
    this.controls.update();
  }

  /**
   * Image de la vue actuelle, rendue en haute définition (largeur `width` px, au plus 4096) ;
   * null si le volet 3D n'est pas affiché.
   */
  capture(width: number): HTMLCanvasElement | null {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return null;
    const r = this.renderer;
    const before = r.getPixelRatio();
    r.setPixelRatio(Math.min(4096 / Math.max(w, h), width / w));
    r.render(this.scene, this.camera);
    const out = document.createElement('canvas');
    out.width = r.domElement.width;
    out.height = r.domElement.height;
    out.getContext('2d')!.drawImage(r.domElement, 0, 0);
    r.setPixelRatio(before);
    r.render(this.scene, this.camera);
    return out;
  }

  /** Vue de dessus, plein cadre. */
  top(): void {
    this.setMode('orbit');
    const b = this.bounds();
    if (!b) return;
    const y = this.store.level.elevation;
    this.controls.target.set(b.cx, y, b.cz);
    this.camera.position.set(b.cx, y + b.size * 1.6 + 3, b.cz + 0.01);
  }

  setMode(m: CamMode): void {
    if (m === this.mode) return;
    this.mode = m;
    if (m === 'walk') {
      this.controls.enabled = false;
      // départ au centre de la première pièce du niveau, à hauteur d'yeux
      const rooms = roomsFor(this.store.level, this.store.version);
      const start = rooms.length
        ? [...rooms].sort((a, b) => b.area - a.area)[0].label
        : (() => {
            const b = this.bounds();
            return b ? { x: b.cx, y: b.cz } : { x: 0, y: 0 };
          })();
      this.camera.position.set(start.x, this.store.level.elevation + EYE, start.y);
      this.camera.rotation.set(0, 0, 0);
    } else {
      if (this.walk.isLocked) this.walk.unlock();
      this.controls.enabled = true;
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      this.controls.target.copy(this.camera.position).addScaledVector(dir, 3);
    }
    this.onMode(m);
  }

  private stepWalk(dt: number): void {
    if (!this.walk.isLocked) return;
    const k = this.keys;
    const fwd =
      (k.has('KeyW') || k.has('KeyZ') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const side =
      (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('KeyQ') || k.has('ArrowLeft') ? 1 : 0);
    if (!fwd && !side) return;
    const speed = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.5 : 1.6) * dt;
    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    dir.y = 0;
    dir.normalize();
    const right = new THREE.Vector3(-dir.z, 0, dir.x);
    const mv = dir.multiplyScalar(fwd).add(right.multiplyScalar(side)).normalize().multiplyScalar(speed);
    const p = this.camera.position;
    // glissement le long des murs : on teste chaque axe séparément
    if (!this.blocked({ x: p.x + mv.x, y: p.z })) p.x += mv.x;
    if (!this.blocked({ x: p.x, y: p.z + mv.z })) p.z += mv.z;
  }

  /** Collision avec les murs du niveau courant ; on passe par les portes. */
  private blocked(p: Pt): boolean {
    const level = this.store.level;
    const final = this.store.doc.settings.render === 'final';
    for (const w of level.walls) {
      if (final && statusOf(w) === 'demolish') continue;
      const d = wallDir(w);
      const L = wallLength(w);
      const vx = p.x - w.a.x;
      const vy = p.y - w.a.y;
      const along = vx * d.x + vy * d.y;
      const perp = Math.abs(-vx * d.y + vy * d.x);
      if (along < -RADIUS || along > L + RADIUS || perp > w.thickness / 2 + RADIUS) continue;
      const door = level.openings.some(
        (o) => o.wallId === w.id && o.kind === 'door' && Math.abs(along - o.pos) < o.width / 2 - 0.08,
      );
      if (!door) return true;
    }
    return false;
  }

  private resize(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- éclairage ----------

  private updateSun(): void {
    const s = sunDirection(this.store.doc.settings);
    const b = this.bounds() ?? { cx: 0, cz: 0, size: 10 };
    const r = b.size + 15;
    this.sun.target.position.set(b.cx, 0, b.cz);
    this.sun.position.set(b.cx + s.x * r, Math.max(0.5, s.up * r), b.cz + s.y * r);
    Object.assign(this.sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: r * 3 });
    this.sun.shadow.camera.updateProjectionMatrix();

    const day = THREE.MathUtils.clamp(s.elevation / 25, 0, 1);
    const night = s.elevation < 0;
    this.sun.intensity = night ? 0 : 0.4 + 1.6 * day;
    this.sun.color.set(s.elevation < 12 ? 0xffd2a0 : 0xffffff);
    this.hemi.intensity = night ? 0.25 : 0.6 + 0.6 * day;
    (this.scene.background as THREE.Color).set(night ? 0x1c2333 : s.elevation < 10 ? 0xead8c4 : 0xdfe7ef);
  }

  // ---------- construction de la scène ----------

  private rebuild(): void {
    this.content.traverse((o) => {
      // les géométries des modèles chargés sont partagées entre les copies : on les garde
      if (o instanceof THREE.Mesh && !o.geometry.userData.shared) o.geometry.dispose();
    });
    this.content.clear();
    const levels = sortedLevels(this.store.doc);
    const lowest = levels[0];
    const final = this.store.doc.settings.render === 'final';
    for (const lv of this.visibleLevels()) {
      const g = new THREE.Group();
      g.position.y = lv.elevation;
      // après travaux : les murs démolis disparaissent et les pièces qu'ils séparaient fusionnent
      const level = final ? { ...lv, walls: lv.walls.filter((w) => statusOf(w) !== 'demolish') } : lv;
      const rooms = final ? computeRooms(level) : roomsFor(lv, this.store.version);
      const below = levels[levels.indexOf(lv) - 1];
      const holes = below ? below.items.filter((i) => i.type === 'stairs').map((i) => itemCorners(i)) : [];
      this.buildFloors(g, rooms, holes, lv !== lowest);
      for (const w of level.walls) {
        const wg = this.buildWall(level, rooms, w);
        if (wg) g.add(wg);
      }
      for (const it of level.items) {
        const ig = this.buildItem(it);
        if (ig) g.add(ig);
      }
      this.content.add(g);
    }
    this.updateSun();
    const has = this.store.doc.levels.some((l) => l.walls.length > 0);
    if (has && !this.hadWalls) this.fit();
    this.hadWalls = has;
  }

  private shape(pts: Pt[], holes: Pt[][]): THREE.Shape {
    // repère de la forme : (x, -y) puis rotation -90° autour de X => z = y du plan
    const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p.x, -p.y)));
    for (const h of holes) s.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p.x, -p.y))));
    return s;
  }

  private buildFloors(g: THREE.Group, rooms: Room[], stairHoles: Pt[][], slab: boolean): void {
    for (const r of rooms) {
      // trémies : partie de l'escalier comprise dans la pièce, légèrement réduite pour rester à l'intérieur
      const holes = stairHoles
        .filter((h) => pointInPoly(centroid(h), r.poly))
        .map((h) => shrink(clipConvex(r.inner, h), 0.01))
        .filter((h) => h.length >= 3 && Math.abs(area(h)) > 0.01);
      // revêtement
      const floor = new THREE.Mesh(
        new THREE.ShapeGeometry(this.shape(r.inner, holes)),
        this.floorMaterial(floorById(r.style?.floor)),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = 0.004;
      floor.receiveShadow = true;
      g.add(floor);
      // dalle sous les étages
      if (slab) {
        const geo = new THREE.ExtrudeGeometry(this.shape(r.poly, holes), { depth: SLAB, bevelEnabled: false });
        const m = new THREE.Mesh(geo, slabMat);
        m.rotation.x = -Math.PI / 2;
        m.position.y = -SLAB;
        m.castShadow = true;
        m.receiveShadow = true;
        g.add(m);
      }
    }
  }

  private floorMaterial(f?: FloorMaterial): THREE.MeshStandardMaterial {
    if (!f) return plainFloor;
    let m = this.floorTextures.get(f.id);
    if (!m) {
      const tex = new THREE.CanvasTexture(floorCanvas(f));
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(1 / f.tile, 1 / f.tile);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      m = new THREE.MeshStandardMaterial({ map: tex, roughness: f.pattern === 'tiles' ? 0.35 : 0.8 });
      this.floorTextures.set(f.id, m);
    }
    return m;
  }

  /** Couleur de peinture du côté d'un mur : celle de la pièce dans laquelle tombe le point. */
  private paintAt(rooms: Room[], p: Pt): THREE.Material {
    const room = rooms.find((r) => pointInPoly(p, r.poly));
    return mat(room?.style?.wallColor ?? DEFAULT_WALL, { rough: 0.9 });
  }

  private buildWall(level: Level, rooms: Room[], w: Wall): THREE.Group | null {
    const st = statusOf(w);
    const final = this.store.doc.settings.render === 'final';
    if (final && st === 'demolish') return null;
    const g = new THREE.Group();
    const d = wallDir(w);
    const n = { x: -d.y, y: d.x };
    g.position.set(w.a.x, 0, w.a.y);
    g.rotation.y = -Math.atan2(d.y, d.x);

    const t = w.thickness;
    const H = w.height;
    const L = wallLength(w);
    const [e0, e1] = wallExtents(level, w);
    const phaseMat = final ? null : st === 'demolish' ? demolishMat : st === 'new' ? newMat : null;
    const edge = mat(DEFAULT_WALL, { rough: 0.9 });

    const box = (x0: number, x1: number, y0: number, y1: number) => {
      if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
      let m: THREE.Material | THREE.Material[];
      if (phaseMat) m = phaseMat;
      else {
        // faces de la boîte : +x, -x, +y, -y, +z (côté normale n), -z
        const cx = (x0 + x1) / 2;
        const c = { x: w.a.x + d.x * cx, y: w.a.y + d.y * cx };
        const off = t / 2 + 0.05;
        const plus = this.paintAt(rooms, { x: c.x + n.x * off, y: c.y + n.y * off });
        const minus = this.paintAt(rooms, { x: c.x - n.x * off, y: c.y - n.y * off });
        m = [edge, edge, edge, edge, plus, minus];
      }
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, t), m);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      g.add(mesh);
    };
    const part = (x0: number, x1: number, y0: number, y1: number, depth: number, m: THREE.Material) => {
      if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4) return;
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, depth), m);
      mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0);
      mesh.castShadow = true;
      g.add(mesh);
    };

    const ops = level.openings
      .filter((o) => o.wallId === w.id)
      .map((o) => ({
        o,
        x0: Math.max(0, o.pos - o.width / 2),
        x1: Math.min(L, o.pos + o.width / 2),
        y0: Math.max(0, o.sill),
        y1: Math.min(H, o.sill + o.height),
      }))
      .sort((a, b) => a.x0 - b.x0);

    let cursor = -e0;
    for (const p of ops) {
      if (p.x0 < cursor) continue; // ouvertures qui se chevauchent : ignorée
      box(cursor, p.x0, 0, H);
      box(p.x0, p.x1, 0, p.y0);
      box(p.x0, p.x1, p.y1, H);
      const f = 0.05; // dormant
      part(p.x0, p.x0 + f, p.y0, p.y1, t * 0.6, frameMat);
      part(p.x1 - f, p.x1, p.y0, p.y1, t * 0.6, frameMat);
      part(p.x0, p.x1, p.y1 - f, p.y1, t * 0.6, frameMat);
      if (p.o.kind === 'window') {
        part(p.x0, p.x1, p.y0, p.y0 + f, t * 0.6, frameMat);
        part(p.x0 + f, p.x1 - f, p.y0 + f, p.y1 - f, 0.02, glassMat);
        part((p.x0 + p.x1) / 2 - 0.025, (p.x0 + p.x1) / 2 + 0.025, p.y0 + f, p.y1 - f, 0.05, frameMat);
      } else {
        part(p.x0 + f, p.x1 - f, p.y0, p.y1 - f, 0.04, doorMat);
      }
      cursor = p.x1;
    }
    box(cursor, L + e1, 0, H);
    return g;
  }

  private buildItem(it: Item): THREE.Group | null {
    const st = statusOf(it);
    const final = this.store.doc.settings.render === 'final';
    if (final && st === 'demolish') return null;
    const g = buildItem(it, !final && st === 'demolish' ? demolishMat : undefined);
    g.position.set(it.x, it.elev, it.y);
    g.rotation.y = -(it.rot * Math.PI) / 180;
    return g;
  }
}

/** Intersection d'un polygone quelconque avec un polygone convexe (Sutherland–Hodgman). */
function clipConvex(subject: Pt[], convex: Pt[]): Pt[] {
  const sign = Math.sign(area(convex)) || 1;
  let out = subject;
  for (let i = 0; i < convex.length && out.length; i++) {
    const a = convex[i];
    const b = convex[(i + 1) % convex.length];
    const side = (p: Pt) => sign * ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x));
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j];
      const q = input[(j + 1) % input.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp >= 0 !== sq >= 0) {
        const t = sp / (sp - sq);
        out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
      }
    }
  }
  return out;
}

const area = (pts: Pt[]): number =>
  pts.reduce((s, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return s + p.x * q.y - q.x * p.y;
  }, 0) / 2;

function shrink(pts: Pt[], d: number): Pt[] {
  if (pts.length < 3) return pts;
  const c = centroid(pts);
  return pts.map((p) => {
    const l = Math.hypot(p.x - c.x, p.y - c.y) || 1;
    return { x: p.x - ((p.x - c.x) / l) * d, y: p.y - ((p.y - c.y) / l) * d };
  });
}

const centroid = (pts: Pt[]): Pt => ({
  x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
  y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
});

/** Texture procédurale d'un revêtement de sol ; l'image couvre `f.tile` mètres. */
function floorCanvas(f: FloorMaterial): HTMLCanvasElement {
  const N = 512;
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const ctx = c.getContext('2d')!;
  const rnd = mulberry(f.id.length * 9973);
  ctx.fillStyle = f.base;
  ctx.fillRect(0, 0, N, N);
  const noise = (alpha: number, size: number) => {
    for (let i = 0; i < 4000; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${alpha * rnd()})`;
      ctx.fillRect(rnd() * N, rnd() * N, size, size);
    }
  };
  if (f.pattern === 'planks') {
    const rows = 8; // lames de 15 cm sur 1,2 m
    const h = N / rows;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * N * 0.6;
      while (x < N) {
        const len = N * (0.45 + rnd() * 0.4);
        ctx.fillStyle = mix(f.base, f.alt, rnd());
        ctx.fillRect(x, r * h, len, h);
        // veinage
        ctx.strokeStyle = 'rgba(60,35,15,0.12)';
        for (let k = 0; k < 4; k++) {
          const y = r * h + rnd() * h;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.bezierCurveTo(x + len / 3, y + (rnd() - 0.5) * 6, x + (2 * len) / 3, y + (rnd() - 0.5) * 6, x + len, y);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(40,25,10,0.45)';
        ctx.fillRect(x, r * h, 2, h);
        x += len;
      }
      ctx.fillStyle = 'rgba(40,25,10,0.45)';
      ctx.fillRect(0, r * h, N, 2);
    }
  } else if (f.pattern === 'tiles') {
    noise(0.05, 2);
    ctx.fillStyle = f.alt;
    ctx.fillRect(0, 0, N, 5);
    ctx.fillRect(0, 0, 5, N);
  } else {
    noise(f.pattern === 'carpet' ? 0.12 : 0.06, f.pattern === 'carpet' ? 2 : 3);
  }
  return c;
}

function mix(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a);
  return '#' + ca.lerp(new THREE.Color(b), t).getHexString();
}

function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
