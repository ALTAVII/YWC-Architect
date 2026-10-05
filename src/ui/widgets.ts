import { STATUS_LABELS, Status } from '../model';

// Champs de formulaire des panneaux.
export function field(
  label: string,
  value: number | string,
  onChange: (v: string) => void,
  opts: {
    step?: number;
    select?: string[][];
    text?: boolean;
    color?: boolean;
    date?: boolean;
    live?: boolean;
    range?: [number, number, number];
  } = {},
): HTMLElement {
  const row = document.createElement('label');
  row.className = 'row';
  const span = document.createElement('span');
  span.textContent = label;
  let input: HTMLInputElement | HTMLSelectElement;
  if (opts.select) {
    input = document.createElement('select');
    for (const [v, text] of opts.select) input.add(new Option(text, v, false, v === value));
  } else {
    input = document.createElement('input');
    if (opts.range) {
      input.type = 'range';
      [input.min, input.max, input.step] = opts.range.map(String) as [string, string, string];
      input.value = String(value);
    } else {
      input.type = opts.color ? 'color' : opts.date ? 'date' : opts.text ? 'text' : 'number';
      if (input.type === 'number') input.step = String(opts.step ?? 0.05);
      input.value = typeof value === 'number' ? String(Math.round(value * 1000) / 1000) : value;
    }
  }
  input.addEventListener(opts.live ? 'input' : 'change', () => onChange(input.value));
  row.append(span, input);
  return row;
}

export function checkbox(label: string, checked: boolean, onChange: (v: boolean) => void): HTMLElement {
  const row = document.createElement('label');
  row.className = 'row';
  const span = document.createElement('span');
  span.textContent = label;
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = checked;
  input.addEventListener('change', () => onChange(input.checked));
  row.append(span, input);
  return row;
}

export function button(label: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  if (cls) b.className = cls;
  b.addEventListener('click', onClick);
  return b;
}

export function btns(...list: HTMLButtonElement[]): HTMLElement {
  const d = document.createElement('div');
  d.className = 'btns';
  d.append(...list);
  return d;
}

export const positive = (v: string, min = 0.01): number | null => {
  const n = parseFloat(v);
  return isFinite(n) && n >= min ? n : null;
};

export const statusOptions = (Object.keys(STATUS_LABELS) as Status[]).map((k) => [k, STATUS_LABELS[k]]);
