// Messages brefs, non bloquants (à la place des alert()).

export type ToastKind = 'info' | 'success' | 'error';

let box: HTMLElement | null = null;

export function toast(message: string, kind: ToastKind = 'info', ms = kind === 'error' ? 6000 : 3000): void {
  if (!box) {
    box = document.createElement('div');
    box.id = 'toasts';
    box.setAttribute('role', 'status');
    box.setAttribute('aria-live', 'polite');
    document.body.append(box);
  }
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  el.addEventListener('click', () => el.remove());
  box.append(el);
  setTimeout(() => el.classList.add('out'), ms);
  setTimeout(() => el.remove(), ms + 300);
}
