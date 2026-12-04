import { isFreeform } from './fcui-freeform-layout.js';
import { freeformGesture } from './fcui-freeform-edit.js';
import { widgetToolsPosition } from './fcui-freeform-view.js';
import { showCmsModal } from './modal-dialog.js';
import { applyWidgetTreeSize, widgetSlots } from './widget-tree.js';

export function displaceWidgetSiblings(moved, siblings, gap) {
  const occupied = Array.isArray(moved) ? [...moved] : [moved];
  return siblings.map(sibling => {
    const horizontallyOverlapping = occupied.filter(other =>
      sibling.x < other.x + other.width && other.x < sibling.x + sibling.width);
    const intersects = y => horizontallyOverlapping.some(other =>
      y < other.y + other.height && other.y < y + sibling.height);
    let y = sibling.y;
    if (intersects(y)) {
      const candidates = [0, 2000];
      for (const other of horizontallyOverlapping) {
        candidates.push(other.y - sibling.height - gap, other.y + other.height + gap);
      }
      const valid = candidates.filter(candidate => candidate >= 0 && candidate <= 2000 && !intersects(candidate))
        .sort((a, b) => Math.abs(a - sibling.y) - Math.abs(b - sibling.y) || a - b);
      if (!valid.length) throw new Error('Nicht genug Platz zum Verschieben der benachbarten Widgets.');
      y = valid[0];
    }
    const result = {...sibling, y};
    occupied.push(result);
    return result;
  });
}

export function compactWidgetSiblings(removed, siblings, gap) {
  const placed = [];
  return [...siblings].sort((a, b) => a.y - b.y || a.x - b.x).map(sibling => {
    let y = sibling.y;
    if (sibling.y >= removed.y + removed.height
      && sibling.x < removed.x + removed.width && removed.x < sibling.x + sibling.width) {
      const minimum = placed.filter(other => sibling.x < other.x + other.width
        && other.x < sibling.x + sibling.width)
        .reduce((bottom, other) => Math.max(bottom, other.y + other.height + gap), 0);
      y = Math.min(sibling.y, Math.max(minimum, sibling.y - removed.height - gap));
    }
    const result = {...sibling, y};
    placed.push(result);
    return result;
  });
}

export function mountWidgetTreeDrag({root, page, tree, elements, wrappers, frame, gridRoot, grid, editing}) {
  const doc = root.ownerDocument;
  const events = new AbortController();
  const options = {signal:events.signal};
  let active;
  let resize;
  let positioning;
  let zones = [];
  let orders = [];
  let scrollFrame;
  let suppressClick = false;
  let selectedWrapper;
  let highlightedContainer;

  function clearTarget() {
    highlightedContainer?.classList.remove('cms-widget-tree-target');
    highlightedContainer = undefined;
  }

  function markTarget(id, x, y, skipParent) {
    const location = containerLocation(x, y, id);
    const node = location?.node;
    const next = node && node.widget.id !== skipParent ? elements.get(node.widget.id) : undefined;
    if (next === highlightedContainer) return;
    clearTarget();
    highlightedContainer = next;
    next?.classList.add('cms-widget-tree-target');
  }

  function fitTools() {
    if (!selectedWrapper) return;
    const tools = selectedWrapper.querySelector(':scope > .cms-widget-tools');
    const browser = doc.defaultView;
    const widget = selectedWrapper.getBoundingClientRect();
    const containerEdit = selectedWrapper.querySelector(':scope > .cms-container-edit');
    if (containerEdit) containerEdit.hidden = widget.width < 248;
    const clip = selectedWrapper.closest('.cms-freeform-viewport, .cms-shared-grid-pane')?.getBoundingClientRect();
    const bounds = {
      left:Math.max(8, clip?.left ?? 8), top:Math.max(8, clip?.top ?? 8),
      right:Math.min(browser.innerWidth - 8, clip?.right ?? browser.innerWidth - 8),
      bottom:Math.min(browser.innerHeight - 8, clip?.bottom ?? browser.innerHeight - 8),
    };
    let visible = widget.right > bounds.left && widget.left < bounds.right
      && widget.bottom > bounds.top && widget.top < bounds.bottom;
    for (let ancestor = selectedWrapper.parentElement; visible && ancestor && ancestor !== root; ancestor = ancestor.parentElement) {
      if (ancestor.localName !== 'cms-widget-container') continue;
      const box = ancestor.getBoundingClientRect();
      visible = widget.right > box.left && widget.left < box.right && widget.bottom > box.top && widget.top < box.bottom;
    }
    tools.style.visibility = visible && !active?.dragging && !positioning?.next && !resize?.size ? '' : 'hidden';
    if (!visible) return;
    tools.style.maxWidth = `${Math.max(56, bounds.right - bounds.left)}px`;
    const box = tools.getBoundingClientRect();
    const style = browser.getComputedStyle(selectedWrapper);
    const clearance = (Number.parseFloat(style.getPropertyValue('--cms-freeform-handle-target')) || 18) + 4;
    const {x, y, placement} = widgetToolsPosition(widget, box, bounds, clearance);
    tools.dataset.placement = placement;
    tools.style.left = `${x}px`;
    tools.style.top = `${y}px`;
  }

  function select(wrapper) {
    if (selectedWrapper) {
      const tools = selectedWrapper.querySelector(':scope > .cms-widget-tools');
      if (tools.matches(':popover-open')) tools.hidePopover();
      const containerEdit = selectedWrapper.querySelector(':scope > .cms-container-edit');
      if (containerEdit) containerEdit.hidden = false;
    }
    selectedWrapper = wrapper;
    if (!wrapper) return;
    wrapper.querySelector(':scope > .cms-widget-tools').showPopover();
    fitTools();
  }

  doc.defaultView.addEventListener('scroll', fitTools, {capture:true, passive:true, signal:events.signal});
  doc.defaultView.addEventListener('resize', fitTools, options);

  function insideSubtree(id, node) {
    while (node) {
      if (node.widget.id === id) return true;
      node = tree.nodes.get(node.widget.placement?.parent);
    }
    return false;
  }

  function clear() {
    for (const zone of zones) zone.remove();
    for (const [wrapper, order] of orders) wrapper.style.order = order;
    for (const node of tree.nodes.values()) if (node.slots.size) elements.get(node.widget.id).requestUpdate();
    zones = [];
    orders = [];
    root.classList.remove('cms-widget-tree-dragging');
    if (scrollFrame !== undefined) doc.defaultView.cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
    active = undefined;
    fitTools();
  }

  function autoScroll() {
    if (!active?.dragging && !positioning?.next) return;
    const {x, y} = active?.dragging ? active : {x:positioning.cursorX, y:positioning.cursorY};
    let scrolled = false;
    const containers = doc.elementsFromPoint(x, y)
      .filter(node => node.localName === 'cms-widget-container' && node.scrollHeight > node.clientHeight);
    for (const container of containers) {
      const box = container.getBoundingClientRect();
      const top = Math.max(box.top, 0);
      const bottom = Math.min(box.bottom, doc.defaultView.innerHeight);
      const step = y < top + 32 ? -12 : y > bottom - 32 ? 12 : 0;
      if (step && ((step < 0 && container.scrollTop > 0)
        || (step > 0 && container.scrollTop + container.clientHeight < container.scrollHeight))) {
        container.scrollTop += step;
        scrolled = true;
        break;
      }
    }
    if (!scrolled) {
      const scroller = doc.scrollingElement;
      const step = y < 32 ? -12 : y > doc.defaultView.innerHeight - 32 ? 12 : 0;
      if (step && scroller) {
        const before = scroller.scrollTop;
        scroller.scrollTop += step;
        scrolled = scroller.scrollTop !== before;
      }
    }
    if (scrolled && positioning?.next) updatePosition(positioning.cursorX, positioning.cursorY);
    scrollFrame = doc.defaultView.requestAnimationFrame(autoScroll);
  }

  function showTargets(id) {
    root.classList.add('cms-widget-tree-dragging');
    for (const node of tree.nodes.values()) {
      if (!node.slots.size || insideSubtree(id, node)) continue;
      const container = elements.get(node.widget.id);
      for (const slot of node.slots.keys()) {
        const children = tree.children(node.widget.id, slot).filter(child => child.widget.id !== id);
        for (const [index, child] of children.entries()) {
          const wrapper = wrappers.get(child.widget.id);
          orders.push([wrapper, wrapper.style.order]);
          wrapper.style.order = String(index * 2 + 1);
        }
        for (let index = 0; index <= children.length; index++) {
          const zone = doc.createElement('div');
          zone.className = 'cms-widget-tree-drop';
          zone.slot = slot;
          zone.style.order = String(index * 2);
          zone.textContent = 'Hier einfügen';
          zone.dataset.parent = node.widget.id;
          zone.dataset.slot = slot;
          zone.dataset.index = String(index);
          container.append(zone);
          zones.push(zone);
        }
      }
      container.requestUpdate();
    }
  }

  function targetAt(x, y, id, dragGeometry) {
    const hit = doc.elementFromPoint(x, y);
    const zone = zones.find(node => node === hit || node.contains(hit));
    if (zone) return {parent:zone.dataset.parent, slot:zone.dataset.slot, index:Number(zone.dataset.index)};
    const sibling = hit?.closest('.cms-widget-tree-child');
    const siblingId = sibling?.dataset.widgetId;
    const placement = tree.nodes.get(siblingId)?.widget.placement;
    if (siblingId && siblingId !== id && placement?.parent) {
      if (insideSubtree(id, tree.nodes.get(placement.parent))) {
        throw new Error('Ein Widget kann nicht in seinen eigenen Teilbaum verschoben werden');
      }
      const children = tree.children(placement.parent, placement.slot).filter(child => child.widget.id !== id);
      const index = children.findIndex(child => child.widget.id === siblingId);
      const box = sibling.getBoundingClientRect();
      const slotBox = sibling.assignedSlot?.getBoundingClientRect();
      const after = slotBox && box.width < slotBox.width * 0.85
        ? x > box.left + box.width / 2 : y > box.top + box.height / 2;
      if (index >= 0) return {parent:placement.parent, slot:placement.slot, index:index + Number(after)};
    }
    if (hit?.closest('cms-widget-container')) throw new Error('Bitte eine markierte Einfügestelle wählen');
    const source = tree.nodes.get(id).widget;
    if (source.placement?.parent === undefined) throw new Error('Bitte eine markierte Inhaltsfläche wählen');
    const surface = isFreeform(page) ? frame?.canvas : gridRoot;
    const box = surface?.getBoundingClientRect();
    if (!box || x < box.left || x > box.right || y < box.top || y > box.bottom) {
      throw new Error('Bitte eine markierte Inhaltsfläche oder die Seitenfläche wählen');
    }
    if (isFreeform(page)) {
      const scale = frame.getScale();
      const rect = {...source.rect, x:Math.round((x - box.left) / scale),
        y:Math.round((y - box.top) / scale)};
      return {rect};
    }
    const columns = Number(grid.getColumn());
    const cell = box.width / columns;
    const scale = box.width / surface.offsetWidth;
    const rowHeight = grid.getCellHeight() * scale;
    const widgetBox = wrappers.get(id)?.getBoundingClientRect();
    const width = dragGeometry?.width ?? widgetBox?.width;
    const height = dragGeometry?.height ?? widgetBox?.height;
    if (!(cell > 0 && rowHeight > 0 && width > 0 && height > 0)) {
      throw new Error('Rastergröße des Widgets konnte nicht ermittelt werden.');
    }
    const w = Math.max(1, Math.min(columns, Math.round(width / cell)));
    const h = Math.max(1, Math.min(1000, Math.round(height / rowHeight)));
    const col = Math.max(1, Math.min(columns - w + 1,
      Math.round((x - box.left - (dragGeometry?.grabX ?? 0.5) * width) / cell) + 1));
    const row = Math.max(1, Math.min(1001 - h,
      Math.round((y - box.top - (dragGeometry?.grabY ?? 0.5) * height) / rowHeight) + 1));
    return {grid:{col,row,w,h}};
  }

  function containerLocation(x, y, id) {
    const hits = doc.elementsFromPoint(x, y);
    const node = hits.flatMap(element => element.localName === 'cms-widget-container'
      ? [...tree.nodes.values()].filter(item => elements.get(item.widget.id) === element && !insideSubtree(id, item)) : [])[0];
    if (!node) return null;
    const container = elements.get(node.widget.id);
    const areas = [...container.shadowRoot.querySelectorAll('.area:not([hidden])')];
    const area = areas.find(item => {
      const box = item.getBoundingClientRect();
      return y >= box.top && y <= box.bottom;
    }) ?? areas[areas.length - 1] ?? container.shadowRoot.querySelector('.area:has(slot[name="content"])');
    const slot = area?.querySelector('slot');
    if (!slot) throw new Error('Keine sichtbare Inhaltsfläche für das Widget vorhanden.');
    return {node, area, slot};
  }

  function containerTarget(x, y, id, width, height, grabX, grabY) {
    const location = containerLocation(x, y, id);
    if (!location) return null;
    const {node, area, slot} = location;
    const wasHidden = area.hidden;
    if (wasHidden) area.hidden = false;
    try {
      const slotBox = slot.getBoundingClientRect();
      const scale = slot.offsetWidth ? slotBox.width / slot.offsetWidth : 0;
      if (!scale) throw new Error('Größe der Inhaltsfläche konnte nicht ermittelt werden.');
      const slotName = slot.name;
      const slotWidth = slot.offsetWidth;
      const gap = Math.round(Number.parseFloat(doc.defaultView.getComputedStyle(slot).rowGap) || 0);
      const columns = Math.max(1, Math.min(12, Math.round((width / scale + gap) * 12 / (slotWidth + gap))));
      const logicalWidth = (slotWidth + gap) * columns / 12 - gap;
      const size = {width:columns, height:Math.max(40, Math.min(2000, Math.round(height / scale)))};
      const position = {
        x:Math.max(0, Math.min(2000, Math.floor(slotWidth - logicalWidth),
          Math.round((x - slotBox.left - grabX * width) / scale))),
        y:Math.max(0, Math.min(2000, Math.round((y - slotBox.top - grabY * height) / scale))),
      };
      const children = tree.children(node.widget.id, slotName).filter(child => child.widget.id !== id);
      const entries = children
        .map(child => {
          const wrapper = wrappers.get(child.widget.id);
          if (!wrapper || wrapper.hidden) return null;
          const geometry = positionGeometry(wrapper, child.widget.id);
          return {id:child.widget.id, geometry, width:wrapper.offsetWidth};
        }).filter(Boolean).sort((a,b) => a.geometry.position.y - b.geometry.position.y);
      const siblings = displaceWidgetSiblings({x:position.x,y:position.y,width:logicalWidth,height:size.height},
        entries.map(({id, width:childWidth, geometry}) => ({id, x:geometry.position.x, y:geometry.position.y,
          width:childWidth, height:geometry.size.height})), gap).map((item, index) => ({
            id:item.id, position:{x:item.x,y:item.y}, size:entries[index].geometry.size,
          }));
      return {parent:node.widget.id,slot:slotName,index:children.length,position,size,siblings};
    } finally {
      if (wasHidden) area.hidden = true;
    }
  }

  function down(event, id) {
    if (event.button !== 0 || active || resize || positioning || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    if (wrappers.get(id)?.classList.contains('cms-widget-selected')
      && root.querySelectorAll('.cms-widget-tree-child.cms-widget-selected').length > 1) {
      editing.onTreeError(new Error('Bitte zuerst die Mehrfachauswahl aufheben.'));
      return;
    }
    let sourceSiblings, sourceError;
    try { sourceSiblings = compactSource(id); } catch (error) { sourceError = error; }
    active = {id, sourceSiblings, sourceError, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY,
      x:event.clientX, y:event.clientY, dragging:false};
  }

  function clearResize() {
    if (!resize) return;
    const {wrapper, style, sized, positioned, bottom} = resize;
    wrapper.style.cssText = style;
    wrapper.toggleAttribute('data-widget-sized', sized);
    wrapper.toggleAttribute('data-widget-positioned', positioned);
    if (bottom === undefined) delete wrapper.dataset.widgetBottom;
    else wrapper.dataset.widgetBottom = bottom;
    wrapper.parentElement.requestUpdate();
    resize = undefined;
    fitTools();
  }

  function resizeDown(event, wrapper, id, dir) {
    if (event.button !== 0 || active || resize || positioning || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    if (wrapper.parentElement.phonePortrait) {
      editing.onTreeError(new Error('Im Smartphone-Hochformat werden Kinder automatisch angeordnet; Größe bitte in der Desktopansicht ändern.'));
      return;
    }
    let geometry;
    try { geometry = positionGeometry(wrapper, id); }
    catch (error) { editing.onTreeError(error); return; }
    resize = {id, wrapper, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      dir, geometry, width:wrapper.offsetWidth, initialHeight:wrapper.offsetHeight,
      wasPositioned:Boolean(tree.nodes.get(id).widget.placement.position),
      style:wrapper.style.cssText, sized:wrapper.hasAttribute('data-widget-sized'),
      positioned:wrapper.hasAttribute('data-widget-positioned'), bottom:wrapper.dataset.widgetBottom, size:null};
  }

  function openSize(id, wrapper) {
    const dialog = doc.createElement('dialog');
    dialog.className = 'cms-widget-tree-move-dialog';
    dialog.setAttribute('aria-label', 'Widgetgröße im Container');
    const form = doc.createElement('form');
    const heading = doc.createElement('h2');
    heading.textContent = 'Widgetgröße im Container';
    const fields = [['Breite (Spalten von 12)', 1, 12, tree.nodes.get(id).widget.placement?.size?.width ?? 12],
      ['Höhe (px)', 40, 2000, tree.nodes.get(id).widget.placement?.size?.height
        ?? Math.max(40, Math.min(2000, wrapper.offsetHeight))]].map(([title, min, max, value]) => {
      const label = doc.createElement('label');
      label.textContent = title;
      const input = doc.createElement('input');
      input.type = 'number';
      input.min = String(min);
      input.max = String(max);
      input.step = '1';
      input.required = true;
      input.value = String(value);
      label.append(input);
      return {label, input};
    });
    const hint = doc.createElement('p');
    hint.textContent = tree.nodes.get(id).widget.placement?.position
      ? 'Die freie Position bleibt beim Ändern der Größe erhalten.'
      : 'Die Position ergibt sich aus der Reihenfolge innerhalb der Inhaltsfläche.';
    if (wrapper.parentElement.phonePortrait) {
      hint.textContent += ' Im Smartphone-Hochformat gilt die automatische Größe; die Einstellung wirkt in breiteren Ansichten.';
    }
    const actions = doc.createElement('div');
    actions.className = 'actions';
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Abbrechen';
    cancel.addEventListener('click', () => dialog.close());
    const submit = doc.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Übernehmen';
    actions.append(cancel, submit);
    form.append(heading, ...fields.map(field => field.label), hint, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const [width, height] = fields.map(field => field.input.valueAsNumber);
      dialog.close();
      editing.onTreeResize(id, {width, height});
    });
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.append(form);
    root.append(dialog);
    showCmsModal(dialog);
  }

  function positionGeometry(wrapper, id) {
    const slot = wrapper.assignedSlot;
    const slotWidth = slot?.offsetWidth;
    const scale = slotWidth ? slot.getBoundingClientRect().width / slotWidth : 0;
    if (!slotWidth || !scale) throw new Error('Größe der Inhaltsfläche konnte nicht ermittelt werden.');
    const box = wrapper.getBoundingClientRect();
    const slotBox = slot.getBoundingClientRect();
    const placement = tree.nodes.get(id).widget.placement;
    return {
        scale, slotWidth, maxX:Math.max(0, Math.min(2000, Math.floor(slotWidth - wrapper.offsetWidth))),
      position:placement.position ?? {
        x:Math.max(0, Math.min(2000, Math.round((box.left - slotBox.left) / scale))),
        y:Math.max(0, Math.min(2000, Math.round((box.top - slotBox.top) / scale))),
      },
      size:placement.size ?? {
        width:Math.max(1, Math.min(12, Math.round((wrapper.offsetWidth + 12) * 12 / (slotWidth + 12)))),
        height:Math.max(40, Math.min(2000, Math.round(wrapper.offsetHeight))),
      },
    };
  }

  function compactSource(id) {
    const source = tree.nodes.get(id)?.widget;
    if (!source?.placement?.parent) return undefined;
    const entries = tree.children(source.placement.parent, source.placement.slot)
      .map(node => ({id:node.widget.id, widget:node.widget, wrapper:wrappers.get(node.widget.id)}));
    if (entries.length < 2) return [];
    const removed = entries.find(entry => entry.id === id);
    if (!removed?.wrapper || removed.wrapper.hidden) throw new Error('Position des entfernten Widgets konnte nicht ermittelt werden.');
    removed.geometry = positionGeometry(removed.wrapper, removed.id);
    for (const entry of entries) {
      if (entry === removed) continue;
      if (!entry.wrapper) throw new Error('Ein Geschwisterwidget konnte nicht ermittelt werden.');
      if (!entry.wrapper.hidden) entry.geometry = positionGeometry(entry.wrapper, entry.id);
      else if (entry.widget.placement?.position && entry.widget.placement?.size) {
        entry.geometry = {position:entry.widget.placement.position, size:entry.widget.placement.size};
      } else throw new Error('Verborgene Containerinhalte müssen vor dem Herausziehen sichtbar sein.');
    }
    const gap = Math.round(Number.parseFloat(doc.defaultView.getComputedStyle(removed.wrapper.assignedSlot).rowGap) || 0);
    return compactWidgetSiblings({x:removed.geometry.position.x, y:removed.geometry.position.y,
      width:removed.wrapper.offsetWidth, height:removed.geometry.size.height},
    entries.filter(entry => entry !== removed).map(entry => ({
      id:entry.id, x:entry.geometry.position.x, y:entry.geometry.position.y,
      width:entry.wrapper.hidden ? Math.max(1, (removed.geometry.slotWidth + 12) * entry.geometry.size.width / 12 - 12)
        : entry.wrapper.offsetWidth, height:entry.geometry.size.height, size:entry.geometry.size,
    })),gap).map(entry => ({id:entry.id,position:{x:entry.x,y:entry.y},size:entry.size}));
  }

  function openPosition(id, wrapper) {
    let geometry;
    try { geometry = positionGeometry(wrapper, id); }
    catch (error) { editing.onTreeError(error); return; }
    const dialog = doc.createElement('dialog');
    dialog.className = 'cms-widget-tree-move-dialog';
    dialog.setAttribute('aria-label', 'Freie Position im Container');
    const form = doc.createElement('form');
    const heading = doc.createElement('h2');
    heading.textContent = 'Freie Position im Container';
    const inputs = ['x', 'y'].map(axis => {
      const label = doc.createElement('label');
      label.textContent = `${axis.toUpperCase()}-Position (px)`;
      const input = doc.createElement('input');
      input.type = 'number';
      input.min = '0';
      input.max = String(axis === 'x' ? geometry.maxX : 2000);
      input.step = '1';
      input.required = true;
      input.value = String(geometry.position[axis]);
      label.append(input);
      return {label, input};
    });
    const hint = doc.createElement('p');
    hint.textContent = 'Die Position gilt innerhalb dieser Inhaltsfläche. Widgets können sich überdecken; im Smartphone-Hochformat gilt die automatische Reihenfolge.';
    const actions = doc.createElement('div');
    actions.className = 'actions';
    const reset = doc.createElement('button');
    reset.type = 'button';
    reset.textContent = 'Automatisch anordnen';
    reset.disabled = !tree.nodes.get(id).widget.placement.position;
    reset.addEventListener('click', () => {
      dialog.close();
      editing.onTreeMove(id, {position:null});
    });
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Abbrechen';
    cancel.addEventListener('click', () => dialog.close());
    const submit = doc.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Übernehmen';
    actions.append(reset, cancel, submit);
    form.append(heading, ...inputs.map(field => field.label), hint, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (!form.reportValidity()) return;
      const [x, y] = inputs.map(field => field.input.valueAsNumber);
      dialog.close();
      editing.onTreeMove(id, {position:{x,y}, size:geometry.size});
    });
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.append(form);
    root.append(dialog);
    showCmsModal(dialog);
  }

  function clearPosition() {
    if (!positioning) return;
    clearTarget();
    positioning.ghost?.remove();
    const {wrapper, entries} = positioning;
    for (const entry of entries) {
      entry.wrapper.style.cssText = entry.style;
      entry.wrapper.toggleAttribute('data-widget-sized', entry.sized);
      entry.wrapper.toggleAttribute('data-widget-positioned', entry.positioned);
      if (entry.bottom === undefined) delete entry.wrapper.dataset.widgetBottom;
      else entry.wrapper.dataset.widgetBottom = entry.bottom;
    }
    wrapper.parentElement.requestUpdate();
    if (scrollFrame !== undefined) doc.defaultView.cancelAnimationFrame(scrollFrame);
    scrollFrame = undefined;
    positioning = undefined;
    fitTools();
  }

  function updatePosition(x, y) {
    const {geometry, wrapper, slotTop, slotLeft} = positioning;
    const slot = wrapper.assignedSlot.getBoundingClientRect();
    const dx = (x - positioning.x - (slot.left - slotLeft)) / geometry.scale;
    const dy = (y - positioning.y - (slot.top - slotTop)) / geometry.scale;
    if (!positioning.next && Math.hypot(dx, dy) < 4) return;
    const group = positioning.entries.filter(item => positioning.selected.has(item.id));
    const deltaX = Math.max(...group.map(item => -item.geometry.position.x),
      Math.min(Math.round(dx), ...group.map(item => item.geometry.maxX - item.geometry.position.x)));
    const deltaY = Math.max(...group.map(item => -item.geometry.position.y),
      Math.min(Math.round(dy), ...group.map(item => 2000 - item.geometry.position.y)));
    const nextX = geometry.position.x + deltaX;
    const nextY = geometry.position.y + deltaY;
    positioning.next = {x:nextX,y:nextY};
    const entries = positioning.entries.filter(item => !positioning.selected.has(item.id))
      .sort((a,b) => a.geometry.position.y - b.geometry.position.y);
    try {
      const moved = group.map(item => ({id:item.id,x:item.geometry.position.x + deltaX,
        y:item.geometry.position.y + deltaY,width:item.width,height:item.geometry.size.height}));
      const siblings = entries.map(({id, width, geometry:other}) => ({
        id, x:other.position.x, y:other.position.y, width, height:other.size.height,
      }));
      const displaced = displaceWidgetSiblings(moved, siblings, positioning.gap);
      positioning.siblings = [...group.filter(item => item.wrapper !== wrapper).map(item => ({
        id:item.id, position:{x:item.geometry.position.x + deltaX,y:item.geometry.position.y + deltaY},
        size:item.geometry.size,
      })), ...displaced.map((item, index) => ({
        id:item.id, position:{x:item.x,y:item.y}, size:entries[index].geometry.size,
      }))];
      positioning.error = undefined;
    } catch (error) {
      positioning.error = error;
      positioning.siblings = [];
    }
    fitTools();
    positioning.cursorX = x;
    positioning.cursorY = y;
    markTarget(positioning.id, x, y, tree.nodes.get(positioning.id).widget.placement.parent);
    const parentBox = wrapper.parentElement.getBoundingClientRect();
    const outside = x < parentBox.left || x > parentBox.right || y < parentBox.top || y > parentBox.bottom;
    if (outside) {
      if (!positioning.ghost) {
        positioning.ghost = doc.createElement('div');
        positioning.ghost.className = 'cms-widget-tree-ghost';
        positioning.ghost.textContent = tree.nodes.get(positioning.id).widget.title || positioning.id;
        doc.body.append(positioning.ghost);
      }
      Object.assign(positioning.ghost.style, {
        left:`${x - positioning.grabX * positioning.width}px`,
        top:`${y - positioning.grabY * positioning.height}px`,
        width:`${positioning.width}px`, height:`${positioning.height}px`,
      });
    } else {
      positioning.ghost?.remove();
      positioning.ghost = undefined;
    }
    applyWidgetTreeSize(wrapper, {placement:{size:geometry.size, position:positioning.next}});
    for (const sibling of positioning.siblings) {
      const entry = positioning.entries.find(item => item.id === sibling.id);
      applyWidgetTreeSize(entry.wrapper, {placement:{size:sibling.size, position:sibling.position}});
    }
    wrapper.parentElement.requestUpdate();
  }

  function positionDown(event, wrapper, id) {
    if (event.button !== 0 || active || resize || positioning || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    if (wrapper.parentElement.phonePortrait) {
      editing.onTreeError(new Error('Im Smartphone-Hochformat werden Kinder automatisch angeordnet; Position bitte in der Desktopansicht ändern.'));
      return;
    }

    let geometry;
    try { geometry = positionGeometry(wrapper, id); }
    catch (error) { editing.onTreeError(error); return; }
    const slotBox = wrapper.assignedSlot.getBoundingClientRect();
    const box = wrapper.getBoundingClientRect();
    const placement = tree.nodes.get(id).widget.placement;
    let entries;
    try {
      entries = tree.children(placement.parent, placement.slot).map(node => {
        const item = wrappers.get(node.widget.id);
        if (!item || item.hidden) return null;
        return {id:node.widget.id, wrapper:item, geometry:positionGeometry(item, node.widget.id),
          width:item.offsetWidth, style:item.style.cssText, sized:item.hasAttribute('data-widget-sized'),
          positioned:item.hasAttribute('data-widget-positioned'), bottom:item.dataset.widgetBottom};
      }).filter(Boolean);
    } catch (error) { editing.onTreeError(error); return; }
    const gap = Math.round(Number.parseFloat(doc.defaultView.getComputedStyle(wrapper.assignedSlot).rowGap) || 0);
    const selected = new Set(entries.filter(entry => entry.wrapper.classList.contains('cms-widget-selected'))
      .map(entry => entry.id));
    selected.add(id);
    let sourceSiblings, sourceError;
    try { sourceSiblings = compactSource(id); } catch (error) { sourceError = error; }
    positioning = {id, wrapper, geometry, entries, gap, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      slotTop:slotBox.top, slotLeft:slotBox.left,
      width:box.width, height:box.height, grabX:(event.clientX - box.left) / box.width,
      grabY:(event.clientY - box.top) / box.height,
      sourceSiblings, sourceError, selected, next:null};
  }

  function openPlacement(id) {
    if (wrappers.get(id)?.classList.contains('cms-widget-selected')
      && root.querySelectorAll('.cms-widget-tree-child.cms-widget-selected').length > 1) {
      editing.onTreeError(new Error('Bitte zuerst die Mehrfachauswahl aufheben.'));
      return;
    }
    const source = tree.nodes.get(id).widget;
    let sourceSiblings, sourceError;
    try { sourceSiblings = compactSource(id); } catch (error) { sourceError = error; }
    const dialog = doc.createElement('dialog');
    dialog.className = 'cms-widget-tree-move-dialog';
    dialog.setAttribute('aria-label', 'Widget positionieren');
    const heading = doc.createElement('h2');
    heading.textContent = 'Widget positionieren';
    const label = (text, control) => {
      const element = doc.createElement('label');
      element.append(doc.createTextNode(text), control);
      return element;
    };
    const select = doc.createElement('select');
    const targets = [];
    if (source.placement?.parent !== undefined) {
      const option = doc.createElement('option');
      option.textContent = 'Seitenfläche';
      option.value = 'root';
      select.append(option);
    }
    for (const node of tree.nodes.values()) for (const slot of node.slots.keys()) {
      if (insideSubtree(id, node)) continue;
      const option = doc.createElement('option');
      option.value = String(targets.length);
      const label = widgetSlots(node.widget.type).find(entry => entry.id === slot).label;
      option.textContent = `${node.widget.title || node.widget.id} — ${label}`;
      targets.push({parent:node.widget.id, slot});
      select.append(option);
    }
    if (!select.options.length) {
      editing.onTreeError(new Error('Keine geeignete Inhaltsfläche verfügbar'));
      return;
    }
    const current = targets.findIndex(target => target.parent === source.placement?.parent
      && target.slot === source.placement?.slot);
    if (current >= 0) select.value = String(current);
    const position = doc.createElement('input');
    position.type = 'number';
    position.min = '1';
    position.step = '1';
    position.required = true;
    const first = doc.createElement('input');
    const second = doc.createElement('input');
    for (const input of [first, second]) {
      input.type = 'number';
      input.min = isFreeform(page) ? '0' : '1';
      input.step = '1';
      input.required = true;
    }
    first.value = String(isFreeform(page) ? source.rect.x : source.grid.col);
    second.value = String(isFreeform(page) ? source.rect.y : source.grid.row);
    const positionLabel = label('Position innerhalb der Inhaltsfläche (ab 1)', position);
    const firstLabel = label(isFreeform(page) ? 'X-Position auf der Seite (px)' : 'Rasterspalte', first);
    const secondLabel = label(isFreeform(page) ? 'Y-Position auf der Seite (px)' : 'Rasterzeile', second);
    const update = () => {
      const target = targets[Number(select.value)];
      const rootTarget = select.value === 'root';
      positionLabel.hidden = rootTarget;
      firstLabel.hidden = secondLabel.hidden = !rootTarget;
      first.disabled = second.disabled = !rootTarget;
      position.disabled = rootTarget;
      if (!rootTarget) {
        const siblings = tree.children(target.parent, target.slot).filter(node => node.widget.id !== id);
        position.max = String(siblings.length + 1);
        const oldIndex = tree.children(target.parent, target.slot).findIndex(node => node.widget.id === id);
        position.value = String(oldIndex < 0 ? siblings.length + 1 : oldIndex + 1);
      }
    };
    select.addEventListener('change', update);
    const form = doc.createElement('form');
    const actions = doc.createElement('div');
    actions.className = 'actions';
    const cancel = doc.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Abbrechen';
    cancel.addEventListener('click', () => dialog.close());
    const submit = doc.createElement('button');
    submit.type = 'submit';
    submit.textContent = 'Übernehmen';
    actions.append(cancel, submit);
    form.append(heading, label('Ziel', select), positionLabel, firstLabel, secondLabel, actions);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const target = select.value === 'root'
        ? isFreeform(page)
          ? {rect:{...source.rect, x:Number(first.value), y:Number(second.value)}}
          : {grid:{...source.grid, col:Number(first.value), row:Number(second.value)}}
        : {...targets[Number(select.value)], index:Number(position.value) - 1};
      if (sourceError && (target.parent !== source.placement?.parent || target.slot !== source.placement?.slot)) {
        editing.onTreeError(sourceError);
        return;
      }
      if (sourceSiblings && (target.parent !== source.placement.parent || target.slot !== source.placement.slot))
        target.sourceSiblings = sourceSiblings;
      dialog.close();
      editing.onTreeMove(id, target);
    });
    dialog.addEventListener('close', () => dialog.remove(), {once:true});
    dialog.append(form);
    root.append(dialog);
    update();
    showCmsModal(dialog);
  }

  doc.addEventListener('pointermove', event => {
    if (positioning?.pointerId === event.pointerId) {
      updatePosition(event.clientX, event.clientY);
      if (positioning.next && scrollFrame === undefined) {
        scrollFrame = doc.defaultView.requestAnimationFrame(autoScroll);
      }
      if (!positioning.next) return;
      event.preventDefault();
      return;
    }
    if (resize?.pointerId === event.pointerId) {
      if (!resize.size && Math.hypot(event.clientX - resize.x, event.clientY - resize.y) < 4) return;
      const {geometry, dir} = resize;
      const dx = (event.clientX - resize.x) / geometry.scale;
      const dy = (event.clientY - resize.y) / geometry.scale;
      const horizontal = dir.includes('e') || dir.includes('w');
      const vertical = dir.includes('n') || dir.includes('s');
      const free = resize.wasPositioned || dir.includes('w') || dir.includes('n');
      const availableWidth = free ? (dir.includes('w') ? geometry.position.x + resize.width
        : geometry.slotWidth - geometry.position.x) : geometry.slotWidth;
      const maxWidth = Math.max(1, Math.min(12, Math.floor((availableWidth + 12) * 12 / (geometry.slotWidth + 12))));
      const width = horizontal ? Math.max(1, Math.min(maxWidth, Math.round(
        (resize.width + (dir.includes('w') ? -dx : dx) + 12) * 12 / (geometry.slotWidth + 12))))
        : geometry.size.width;
      const maxHeight = dir.includes('n') ? Math.min(2000, geometry.position.y + resize.initialHeight) : 2000;
      const height = vertical ? Math.max(40, Math.min(maxHeight,
        Math.round(resize.initialHeight + (dir.includes('n') ? -dy : dy)))) : geometry.size.height;
      resize.size = {width, height};
      const newWidth = (geometry.slotWidth + 12) * width / 12 - 12;
      resize.position = free ? {
        x:Math.max(0, Math.min(2000, Math.round(geometry.position.x + (dir.includes('w') ? resize.width - newWidth : 0)))),
        y:Math.max(0, Math.min(2000, Math.round(geometry.position.y + (dir.includes('n') ? resize.initialHeight - height : 0)))),
      } : null;
      applyWidgetTreeSize(resize.wrapper, {placement:{size:resize.size, position:resize.position}});
      resize.wrapper.parentElement.requestUpdate();
      fitTools();
      event.preventDefault();
      return;
    }
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.dragging && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) >= 6) {
      active.dragging = true;
      fitTools();
      showTargets(active.id);
      scrollFrame = doc.defaultView.requestAnimationFrame(autoScroll);
    }
    active.x = event.clientX;
    active.y = event.clientY;
    if (active.dragging) event.preventDefault();
  }, options);
  doc.addEventListener('pointerup', event => {
    if (positioning?.pointerId === event.pointerId) {
      const {id, geometry, next, siblings, error, wrapper, width, height, grabX, grabY, sourceSiblings, sourceError, selected} = positioning;
      const parent = wrapper.parentElement.getBoundingClientRect();
      const outside = event.clientX < parent.left || event.clientX > parent.right
        || event.clientY < parent.top || event.clientY > parent.bottom;
      let target;
      let targetError;
      let transfer = outside;
      if (next) {
        try {
          const location = containerLocation(event.clientX, event.clientY, id);
          const placement = tree.nodes.get(id).widget.placement;
          transfer ||= Boolean(location && (location.node.widget.id !== placement.parent || location.slot.name !== placement.slot));
          if (transfer && selected.size > 1) throw new Error('Mehrfachauswahl kann nicht einzeln aus dem Container übertragen werden.');
          if (transfer && sourceError) throw sourceError;
          if (transfer && location) target = containerTarget(event.clientX, event.clientY, id, width, height, grabX, grabY);
          if (transfer && !target) {
            target = targetAt(event.clientX, event.clientY, id, {width,height,grabX,grabY});
            if (target.rect) {
              const box = frame.canvas.getBoundingClientRect();
              const scale = frame.getScale();
              const rect = {...target.rect, x:Math.round((event.clientX - box.left - grabX * width) / scale),
                y:Math.round((event.clientY - box.top - grabY * height) / scale),
                w:Math.round(width / scale), h:Math.round(height / scale)};
              const widgets = page.widgets.filter(widget => widget.id !== id && widget.placement?.parent === undefined);
              if (frame.navigationRect) widgets.push({rect:frame.navigationRect});
              target.rect = freeformGesture(rect, 'move', 0, 0, page.canvas, widgets, event.altKey).rect;
            }
          }
        } catch (reason) { targetError = reason; }
      }
      if (target && transfer) {
        const source = tree.nodes.get(id).widget.placement;
        if (target.parent !== source.parent || target.slot !== source.slot) target.sourceSiblings = sourceSiblings;
      }
      clearPosition();
      if (next) {
        suppressClick = true;
        doc.defaultView.setTimeout(() => { suppressClick = false; }, 0);
        if (targetError || (!transfer && error)) editing.onTreeError(targetError || error);
        else if (transfer) editing.onTreeMove(id, target);
        else editing.onTreeMove(id, {position:next, size:geometry.size, siblings}, [...selected]);
      }
      return;
    }
    if (resize?.pointerId === event.pointerId) {
      const {id, size, position} = resize;
      clearResize();
      if (size && position) editing.onTreeMove(id, {position, size});
      else if (size) editing.onTreeResize(id, size);
      return;
    }
    if (!active || active.pointerId !== event.pointerId) return;
    const {id, dragging, sourceSiblings, sourceError} = active;
    if (!dragging) {
      clear();
      openPlacement(id);
      return;
    }
    event.preventDefault();
    suppressClick = true;
    doc.defaultView.setTimeout(() => { suppressClick = false; }, 0);
    let target;
    try {
      target = targetAt(event.clientX, event.clientY, id);
      const source = tree.nodes.get(id).widget.placement;
      if (sourceError && (target.parent !== source?.parent || target.slot !== source?.slot)) throw sourceError;
      if (sourceSiblings && (target.parent !== source.parent || target.slot !== source.slot))
        target.sourceSiblings = sourceSiblings;
    } catch (error) {
      clear();
      editing.onTreeError(error);
      return;
    }
    clear();
    editing.onTreeMove(id, target);
  }, options);
  doc.addEventListener('pointercancel', event => {
    if (positioning?.pointerId === event.pointerId) clearPosition();
    if (active?.pointerId === event.pointerId) clear();
    if (resize?.pointerId === event.pointerId) clearResize();
  }, options);
  doc.defaultView.addEventListener('blur', () => clearPosition(), options);
  doc.addEventListener('keydown', event => {
    if (positioning && event.key === 'Escape') {
      event.preventDefault();
      clearPosition();
    }
    if (resize && event.key === 'Escape') {
      event.preventDefault();
      clearResize();
    }
    if (active && event.key === 'Escape') {
      event.preventDefault();
      clear();
    }
  }, options);
  root.addEventListener('click', event => {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, {capture:true, signal:events.signal});
  return {
    markTarget,
    clearTarget,
    containerTarget(id, x, y, width, height, grabX, grabY) {
      return containerTarget(x, y, id, width, height, grabX, grabY);
    },
    add(button, id) {
      button.addEventListener('pointerdown', event => down(event, id), options);
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (event.detail === 0) openPlacement(id);
      }, options);
    },
    addResize(wrapper, id) {
      const controls = wrapper.querySelector(':scope > .cms-widget-tools');
      const move = doc.createElement('button');
      move.type = 'button';
      move.className = 'cms-widget-drag';
      move.setAttribute('aria-label', 'Widget im Container verschieben');
      move.title = 'Widget im Container verschieben';
      // GridStack also registers touch handlers on descendant drag handles.
      move.addEventListener('touchstart', event => event.stopImmediatePropagation(), options);
      move.addEventListener('pointerdown', event => {
        positionDown(event, wrapper, id);
      }, options);
      move.addEventListener('click', event => {
        event.stopPropagation();
        if (event.detail === 0) openPosition(id, wrapper);
      }, options);
      wrapper.append(move);
      const geometry = doc.createElement('button');
      geometry.type = 'button';
      geometry.className = 'cms-widget-geometry';
      geometry.textContent = '↔';
      geometry.title = 'Größe im Container einstellen';
      geometry.setAttribute('aria-label', geometry.title);
      geometry.addEventListener('click', event => {
        event.stopPropagation();
        openSize(id, wrapper);
      }, options);
      controls.append(geometry);
      const handles = doc.createElement('div');
      handles.className = 'cms-widget-tree-handles';
      for (const edge of ['top', 'right', 'bottom', 'left']) {
        const position = doc.createElement(edge === 'top' ? 'button' : 'div');
        if (edge === 'top') {
          position.type = 'button';
          position.title = 'Widget am Rahmen verschieben; per Tastatur Position einstellen';
          position.setAttribute('aria-label', position.title);
          position.addEventListener('click', event => {
            event.stopPropagation();
            if (event.detail === 0) openPosition(id, wrapper);
          }, options);
        }
        position.className = `cms-widget-tree-position cms-widget-tree-position-${edge}`;
        position.addEventListener('touchstart', event => event.stopImmediatePropagation(), options);
        position.addEventListener('pointerdown', event => positionDown(event, wrapper, id), options);
        handles.append(position);
      }
      for (const dir of ['n','ne','e','se','s','sw','w','nw']) {
        const button = doc.createElement('button');
        button.type = 'button';
        button.className = 'cms-widget-tree-resize';
        button.dataset.dir = dir;
        button.title = `Widgetgröße ${dir} ziehen; per Tastatur Einstellungen öffnen`;
        button.setAttribute('aria-label', button.title);
        button.addEventListener('touchstart', event => event.stopImmediatePropagation(), options);
        button.addEventListener('pointerdown', event => resizeDown(event, wrapper, id, dir), options);
        button.addEventListener('click', event => {
          event.stopPropagation();
          if (event.detail === 0) editing.onEdit(id);
        }, options);
        handles.append(button);
      }
      wrapper.append(handles);
    },
    select,
    refresh:fitTools,
    destroy() { select(null); clearTarget(); clearPosition(); clearResize(); clear(); events.abort(); },
  };
}
