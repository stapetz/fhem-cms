export function installDialogGeometry(dialog, moveButton, resizeButton) {
  const browser = dialog.ownerDocument.defaultView;
  const properties = ['position', 'left', 'top', 'right', 'bottom', 'margin', 'width', 'height', 'max-width', 'max-height'];
  const listeners = new AbortController();
  const {signal} = listeners;
  let active = null;
  let changed = false;
  let baseline = null;

  const snapshot = () => Object.fromEntries(properties.map(name => [name, {
    value:dialog.style.getPropertyValue(name), priority:dialog.style.getPropertyPriority(name),
  }]));
  const restore = styles => {
    for (const name of properties) {
      if (styles[name].value) dialog.style.setProperty(name, styles[name].value, styles[name].priority);
      else dialog.style.removeProperty(name);
    }
  };
  const bounds = () => ({width:browser.innerWidth, height:browser.innerHeight});
  const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));
  const apply = box => {
    if (!changed) baseline = snapshot();
    const viewport = bounds();
    const margin = 8;
    const maxWidth = Math.max(1, viewport.width - 2 * margin);
    const maxHeight = Math.max(1, viewport.height - 2 * margin);
    const width = clamp(box.width, Math.min(320, maxWidth), maxWidth);
    const height = clamp(box.height, Math.min(240, maxHeight), maxHeight);
    const left = clamp(box.left, margin, viewport.width - margin - width);
    const top = clamp(box.top, margin, viewport.height - margin - height);
    Object.assign(dialog.style, {position:'fixed', left:`${left}px`, top:`${top}px`, right:'auto', bottom:'auto',
      margin:'0', width:`${width}px`, height:`${height}px`, maxWidth:'none', maxHeight:'none'});
    changed = true;
  };
  const rect = () => {
    const box = dialog.getBoundingClientRect();
    return {left:box.left, top:box.top, width:box.width, height:box.height};
  };
  const update = (kind, box, dx, dy) => apply(kind === 'move'
    ? {...box, left:box.left + dx, top:box.top + dy}
    : {...box, width:box.width + dx, height:box.height + dy});
  const bind = (button, kind) => {
    button.addEventListener('pointerdown', event => {
      if (!event.isPrimary || event.button !== 0 || !dialog.open || active) return;
      event.preventDefault();
      active = {kind, pointer:event.pointerId, x:event.clientX, y:event.clientY, box:rect(), styles:snapshot(), changed, baseline};
      try { button.setPointerCapture(event.pointerId); } catch {}
    }, {signal});
    button.addEventListener('pointermove', event => {
      if (active?.pointer !== event.pointerId) return;
      update(kind, active.box, event.clientX - active.x, event.clientY - active.y);
    }, {signal});
    const finish = (event, cancel) => {
      if (active?.pointer !== event.pointerId) return;
      if (cancel) { restore(active.styles); changed = active.changed; baseline = active.baseline; }
      active = null;
      if (button.hasPointerCapture?.(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener('pointerup', event => finish(event, false), {signal});
    button.addEventListener('pointercancel', event => finish(event, true), {signal});
    button.addEventListener('keydown', event => {
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        event.stopPropagation();
        restore(active.styles);
        changed = active.changed;
        baseline = active.baseline;
        if (button.hasPointerCapture?.(active.pointer)) button.releasePointerCapture(active.pointer);
        active = null;
        return;
      }
      const direction = {ArrowLeft:[-1, 0], ArrowRight:[1, 0], ArrowUp:[0, -1], ArrowDown:[0, 1]}[event.key];
      if (!direction || !dialog.open) return;
      event.preventDefault();
      const step = event.shiftKey ? 40 : 10;
      update(kind, rect(), direction[0] * step, direction[1] * step);
    }, {signal});
  };
  bind(moveButton, 'move');
  bind(resizeButton, 'resize');
  browser.addEventListener('resize', () => { if (dialog.open && changed) apply(rect()); }, {signal});
  const reset = () => {
    if (active) {
      const button = active.kind === 'move' ? moveButton : resizeButton;
      if (button.hasPointerCapture?.(active.pointer)) button.releasePointerCapture(active.pointer);
    }
    active = null;
    changed = false;
    if (baseline) restore(baseline);
    baseline = null;
  };
  return {reset, destroy() { reset(); listeners.abort(); }};
}