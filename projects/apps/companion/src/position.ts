type Anchor = { x: number; y: number };
const inset = 8;

export function readAnchor(value: unknown): Anchor | undefined {
  if (typeof value !== 'string' || !/^[\d.]+,[\d.]+$/.test(value)) return;
  const [x, y] = value.split(',').map(Number);
  if (x >= 0 && x <= 1 && y >= 0 && y <= 1) return { x, y };
}

function extent(size: number, panel: number) {
  return Math.max(0, size - panel - 2 * inset);
}

function fraction(value: number, span: number) {
  if (value <= inset + 16) return 0;
  if (value >= inset + span - 16) return 1;
  return (value - inset) / span;
}

export function snap(player: HTMLElement) {
  return {
    x: fraction(player.offsetLeft, extent(innerWidth, player.offsetWidth)),
    y: fraction(player.offsetTop, extent(innerHeight, player.offsetHeight)),
  };
}

export function move(player: HTMLElement, x: number, y: number) {
  player.style.left = `${Math.max(inset, Math.min(x, innerWidth - player.offsetWidth - inset))}px`;
  player.style.top = `${Math.max(inset, Math.min(y, innerHeight - player.offsetHeight - inset))}px`;
  if (player.classList.contains('player')) player.toggleAttribute('data-peek-right', x < 60 && innerWidth - player.offsetWidth - x > x);
}

export function placeSettings(player: HTMLElement, dialog: HTMLDialogElement) {
  if (!dialog.open) return;
  const box = player.getBoundingClientRect();
  const above = box.top >= innerHeight - box.bottom;
  const left = box.left >= innerWidth - box.right;
  const room = (above ? box.top : innerHeight - box.bottom) - inset;
  const sideRoom = (left ? box.left : innerWidth - box.right) - inset;
  const horizontal = sideRoom >= dialog.offsetWidth;
  // In a narrow viewport, scroll the settings instead of covering the player.
  if (!horizontal && room >= 180) dialog.style.maxHeight = `${room}px`;
  else dialog.style.removeProperty('max-height');
  const { offsetWidth: width, offsetHeight: height } = dialog;
  let x = left ? box.right - width : box.left;
  let y = above ? box.top - height : box.bottom;
  let side = above ? 'above' : 'below';
  if (horizontal && room < height) {
    side = left ? 'left' : 'right';
    x = left ? box.left - width : box.right;
    y = above ? box.bottom - height : box.top;
  }
  dialog.dataset.side = side;
  move(dialog, x, y);
}

export function restore(player: HTMLElement, anchor?: Anchor) {
  if (!anchor) {
    player.removeAttribute('data-peek-right');
    player.style.removeProperty('left');
    player.style.removeProperty('top');
    return;
  }
  move(player, inset + anchor.x * extent(innerWidth, player.offsetWidth), inset + anchor.y * extent(innerHeight, player.offsetHeight));
}

export function avoidWord(player: HTMLElement, word: DOMRect) {
  if (player.matches(':active') || player.querySelector(':active')) return;
  const box = player.getBoundingClientRect();
  if (word.right <= box.left || word.left >= box.right || word.bottom <= box.top || word.top >= box.bottom) return;
  const bottom = innerHeight - box.height - inset;
  const right = innerWidth - box.width - inset;
  if (word.top > box.height + inset || word.bottom < bottom) {
    move(player, box.left, word.top > innerHeight - word.bottom ? inset : bottom);
  } else if (word.left > box.width + inset || word.right < right) {
    move(player, word.left > innerWidth - word.right ? inset : right, box.top);
  }
}
