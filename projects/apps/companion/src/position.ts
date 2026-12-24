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
}

export function placeSettings(player: HTMLElement, dialog: HTMLDialogElement) {
  if (!dialog.open) return;
  const box = player.getBoundingClientRect();
  const gap = 10;
  const above = box.top >= innerHeight - box.bottom;
  const left = box.left >= innerWidth - box.right;
  const placement = dialog.dataset.placement;
  const room = (above ? box.top : innerHeight - box.bottom) - gap - inset;
  const sideRoom = (left ? box.left : innerWidth - box.right) - gap - inset;
  dialog.style.setProperty('--side-room', `${sideRoom}px`);
  const horizontal = sideRoom >= dialog.offsetWidth;
  // In a narrow viewport, scroll the settings instead of covering the player.
  if (!horizontal && room >= 180 && placement !== 'overlay') dialog.style.maxHeight = `${room}px`;
  else dialog.style.removeProperty('max-height');
  const { offsetWidth: width, offsetHeight: height } = dialog;
  let x = left ? box.right - width : box.left;
  let y = above ? box.top - height - gap : box.bottom + gap;
  let side = above ? 'above' : 'below';
  if (placement === 'overlay') {
    y = above ? box.bottom - height : box.top;
  } else if (horizontal && (room < height || placement === 'side')) {
    side = left ? 'left' : 'right';
    x = left ? box.left - width - gap : box.right + gap;
    y = above ? box.bottom - height : box.top;
  } else if (placement === 'gear') {
    const gear = player.querySelector('[aria-label="Settings"]')?.getBoundingClientRect();
    if (gear) x = gear.left + (gear.width - width) / 2;
  } else if (placement === 'fold') {
    y += above ? gap : -gap;
  }
  dialog.dataset.side = side;
  move(dialog, x, y);
}

export function restore(player: HTMLElement, anchor?: Anchor) {
  if (!anchor) {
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
