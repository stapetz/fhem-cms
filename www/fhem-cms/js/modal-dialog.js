import { installCloseButton, requestDialogClose } from './close-button.js';

const guarded = new WeakSet();
const escapeGuarded = new WeakSet();

export function isEventInPopup(event, ownPopup) {
  const popup = event.composedPath().find(node => node.matches?.('dialog, .cms-menu-items, :popover-open'));
  return Boolean(popup && popup !== ownPopup);
}

function canScroll(event, popup, delta, axis) {
  for (const node of event.composedPath()) {
    if (node.nodeType === 1) {
      const vertical = axis === 'y';
      const overflow = getComputedStyle(node)[vertical ? 'overflowY' : 'overflowX'];
      const limit = vertical ? node.scrollHeight - node.clientHeight : node.scrollWidth - node.clientWidth;
      const position = vertical ? node.scrollTop : node.scrollLeft;
      if (/^(auto|scroll|overlay)$/.test(overflow) && limit > 0
        && (delta < 0 ? position > 0.5 : position < limit - 0.5)) return true;
    }
    if (node === popup) break;
  }
  return false;
}

export function containPopupScroll(popup) {
  if (guarded.has(popup)) return;
  guarded.add(popup);
  const contain = (event, x, y) => {
    if (event.defaultPrevented || (!x && !y)) return;
    const vertical = Math.abs(y) >= Math.abs(x);
    if (!canScroll(event, popup, vertical ? y : x, vertical ? 'y' : 'x')) event.preventDefault();
  };
  popup.addEventListener('wheel', event => {
    if (!event.ctrlKey && !event.metaKey) contain(event, event.deltaX, event.deltaY);
  }, { passive: false });

  let touch;
  popup.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  popup.addEventListener('touchmove', event => {
    const next = event.touches.length === 1 ? event.touches[0] : null;
    if (touch && next && touch.identifier === next.identifier) {
      contain(event, touch.clientX - next.clientX, touch.clientY - next.clientY);
    }
    touch = next;
  }, { passive: false });
}

export function showCmsModal(dialog) {
  installCloseButton(dialog);
  if (!escapeGuarded.has(dialog)) {
    escapeGuarded.add(dialog);
    let activeColor;
    dialog.addEventListener('click', event => {
      const color = event.composedPath().find(node => node.matches?.('input[type="color"]'));
      activeColor = color;
    }, true);
    for (const type of ['change', 'cancel']) dialog.addEventListener(type, event => {
      const color = event.composedPath().find(node => node.matches?.('input[type="color"]'));
      if (!color) return;
      if (activeColor === color) activeColor = undefined;
      if (type === 'cancel') event.stopPropagation();
    }, true);
    dialog.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.repeat) return;
      const path = event.composedPath();
      if (activeColor) {
        activeColor = undefined;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (path.some(node => node.matches?.(':popover-open'))
        || path.find(node => node.matches?.('dialog:modal')) !== dialog) return;
      event.preventDefault();
      requestDialogClose(dialog);
    });
  }
  dialog.style.setProperty('--cms-surface', 'var(--cms-dialog-surface, #202e27)');
  // The dialog is the last scroll container, including when its content fits.
  dialog.style.overscrollBehavior = 'contain';
  containPopupScroll(dialog);
  dialog.showModal();
}
