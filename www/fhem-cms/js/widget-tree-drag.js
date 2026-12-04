import { isFreeform } from './fcui-freeform-layout.js';
import { widgetToolsPosition } from './fcui-freeform-view.js';
import { showCmsModal } from './modal-dialog.js';
import { applyWidgetTreeSize, widgetSlots } from './widget-tree.js';

export function displaceWidgetSiblings(moved, siblings, gap) {
  const occupied = [moved];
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
    const containers = doc.elementsFromPoint(x, y)
      .filter(node => node.localName === 'cms-widget-container' && node.scrollHeight > node.clientHeight);
    for (const container of containers) {
      const box = container.getBoundingClientRect();
      const step = y < box.top + 32 ? -12 : y > box.bottom - 32 ? 12 : 0;
      if (step && ((step < 0 && container.scrollTop > 0)
        || (step > 0 && container.scrollTop + container.clientHeight < container.scrollHeight))) {
        container.scrollTop += step;
        if (positioning?.next) updatePosition(positioning.cursorX, positioning.cursorY);
        break;
      }
    }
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

  function targetAt(x, y, id) {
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
    const scale = frame?.getScale() ?? 1;
    const cell = box.width / Number(grid.getColumn());
    const rowHeight = grid.getCellHeight() * scale;
    return {grid:{...source.grid, col:Math.floor((x - box.left) / cell) + 1,
      row:Math.floor((y - box.top) / rowHeight) + 1}};
  }

  function down(event, id) {
    if (event.button !== 0 || active || resize || positioning || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    active = {id, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY,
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
    const nextX = Math.max(0, Math.min(geometry.maxX, Math.round(geometry.position.x + dx)));
    const nextY = Math.max(0, Math.min(2000, Math.round(geometry.position.y + dy)));
    positioning.next = {x:nextX,y:nextY};
    const entries = positioning.entries.filter(item => item.wrapper !== wrapper)
      .sort((a,b) => a.geometry.position.y - b.geometry.position.y);
    try {
      const moved = {x:nextX, y:nextY, width:wrapper.offsetWidth, height:geometry.size.height};
      const siblings = entries.map(({id, width, geometry:other}) => ({
        id, x:other.position.x, y:other.position.y, width, height:other.size.height,
      }));
      const displaced = displaceWidgetSiblings(moved, siblings, positioning.gap);
      positioning.siblings = displaced.map((item, index) => ({
        id:item.id, position:{x:item.x,y:item.y}, size:entries[index].geometry.size,
      }));
      positioning.error = undefined;
    } catch (error) {
      positioning.error = error;
      positioning.siblings = [];
    }
    fitTools();
    positioning.cursorX = x;
    positioning.cursorY = y;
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
    positioning = {id, wrapper, geometry, entries, gap, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      slotTop:slotBox.top, slotLeft:slotBox.left,
      next:null};
  }

  function openPlacement(id) {
    const source = tree.nodes.get(id).widget;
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
      const {id, geometry, next, siblings, error} = positioning;
      clearPosition();
      if (next) {
        suppressClick = true;
        doc.defaultView.setTimeout(() => { suppressClick = false; }, 0);
        if (error) editing.onTreeError(error);
        else editing.onTreeMove(id, {position:next, size:geometry.size, siblings});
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
    const {id, dragging} = active;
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
    event.stopPropagation();
  }, {capture:true, signal:events.signal});
  return {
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
    destroy() { select(null); clearPosition(); clearResize(); clear(); events.abort(); },
  };
}
