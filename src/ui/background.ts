import { $, edit, fmt, plan, store } from './ctx';
import { btns, button, field, positive } from './widgets';
import { addImage } from './persistence';

// Plan scanné ou photo affiché sous le dessin, à calibrer.
export function renderBackground(): void {
  const bp = $('bg-props');
  bp.replaceChildren();
  const bg = store.level.background;
  if (!bg) return;
  bp.append(
    field(
      'Opacité',
      bg.opacity,
      (v) => {
        bg.opacity = parseFloat(v);
        store.emit();
      },
      { range: [0.05, 1, 0.05], live: true },
    ),
    field(
      'Largeur réelle (m)',
      bg.pw * bg.mpp,
      (v) => {
        const n = positive(v, 0.1);
        if (n !== null) edit(() => (bg.mpp = n / bg.pw));
      },
      { step: 0.1 },
    ),
    btns(
      button('Calibrer', () => plan.setTool('calibrate')),
      button('Déplacer', () => plan.setTool('bgmove')),
      button('Retirer', () => edit(() => (store.level.background = undefined)), 'red'),
    ),
  );
}

export function initBackground(): void {
  $('bg-import').addEventListener('click', () => $<HTMLInputElement>('bg-file').click());
  $<HTMLInputElement>('bg-file').addEventListener('change', (e) => {
    const input = e.target as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => {
      const src = reader.result as string;
      const img = new Image();
      img.onload = () => {
        const id = addImage(src);
        // échelle provisoire : l'image fait 10 m de large, à calibrer ensuite
        const mpp = 10 / img.naturalWidth;
        edit(() => {
          store.level.background = {
            imageId: id,
            x: 0,
            y: 0,
            mpp,
            pw: img.naturalWidth,
            ph: img.naturalHeight,
            opacity: 0.5,
          };
        });
        plan.fit();
        plan.setTool('calibrate');
      };
      img.src = src;
    };
    reader.readAsDataURL(f);
  });

  plan.onCalibrate = (a, b) => {
    const bg = store.level.background;
    if (!bg) return;
    const measured = Math.hypot(b.x - a.x, b.y - a.y);
    if (measured < 1e-6) return;
    const answer = prompt('Distance réelle entre les deux points (en mètres) :', fmt(measured));
    const real = answer ? parseFloat(answer.replace(',', '.')) : NaN;
    if (!isFinite(real) || real <= 0) return;
    const f = real / measured;
    edit(() => {
      // le premier point reste fixe
      bg.x = a.x - (a.x - bg.x) * f;
      bg.y = a.y - (a.y - bg.y) * f;
      bg.mpp *= f;
    });
  };
}
