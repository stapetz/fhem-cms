import { isFreeform } from './fcui-freeform-layout.js';
import { showCmsModal } from './modal-dialog.js';
import { applyWidgetTreeSize, widgetSlots } from './widget-tree.js';

export function mountWidgetTreeDrag({root, page, tree, elements, wrappers, frame, gridRoot, grid, editing}) {
  const doc = root.ownerDocument;
  const events = new AbortController();
  const options = {signal:events.signal};
  let active;
  let resize;
  let zones = [];
  let orders = [];
  let scrollFrame;
  let suppressClick = false;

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
  }

  function autoScroll() {
    if (!active?.dragging) return;
    const {x, y} = active;
    const containers = doc.elementsFromPoint(x, y)
      .filter(node => node.localName === 'cms-widget-container' && node.scrollHeight > node.clientHeight);
    for (const container of containers) {
      const box = container.getBoundingClientRect();
      const step = y < box.top + 32 ? -12 : y > box.bottom - 32 ? 12 : 0;
      if (step && ((step < 0 && container.scrollTop > 0)
        || (step > 0 && container.scrollTop + container.clientHeight < container.scrollHeight))) {
        container.scrollTop += step;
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
    if (event.button !== 0 || active || resize || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    active = {id, pointerId:event.pointerId, startX:event.clientX, startY:event.clientY,
      x:event.clientX, y:event.clientY, dragging:false};
  }

  function clearResize() {
    if (!resize) return;
    const {wrapper, basis, height, sized} = resize;
    if (basis) wrapper.style.setProperty('--cms-child-basis', basis);
    else wrapper.style.removeProperty('--cms-child-basis');
    wrapper.style.height = height;
    if (!sized) delete wrapper.dataset.widgetSized;
    resize = undefined;
  }

  function resizeDown(event, wrapper, id) {
    if (event.button !== 0 || active || resize || root.inert) return;
    event.preventDefault();
    event.stopPropagation();
    if (wrapper.parentElement.phonePortrait) {
      editing.onTreeError(new Error('Im Smartphone-Hochformat werden Kinder automatisch angeordnet; Größe bitte in der Desktopansicht ändern.'));
      return;
    }
    const slot = wrapper.assignedSlot;
    const slotWidth = slot?.offsetWidth;
    const scale = slotWidth ? slot.getBoundingClientRect().width / slotWidth : 0;
    if (!slotWidth || !scale) {
      editing.onTreeError(new Error('Größe der Inhaltsfläche konnte nicht ermittelt werden.'));
      return;
    }
    resize = {id, wrapper, pointerId:event.pointerId, x:event.clientX, y:event.clientY,
      width:wrapper.offsetWidth, initialHeight:wrapper.offsetHeight, slotWidth, scale,
      basis:wrapper.style.getPropertyValue('--cms-child-basis'), height:wrapper.style.height,
      sized:wrapper.hasAttribute('data-widget-sized'), size:null};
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
    hint.textContent = 'Die Position ergibt sich aus der Reihenfolge innerhalb der Inhaltsfläche.'
      + (wrapper.parentElement.phonePortrait
        ? ' Im Smartphone-Hochformat gilt die automatische Größe; die Einstellung wirkt in breiteren Ansichten.' : '');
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
    if (resize?.pointerId === event.pointerId) {
      if (!resize.size && Math.hypot(event.clientX - resize.x, event.clientY - resize.y) < 4) return;
      const width = Math.max(1, Math.min(12, Math.round(
        (resize.width + (event.clientX - resize.x) / resize.scale + 12) * 12 / (resize.slotWidth + 12))));
      const height = Math.max(40, Math.min(2000,
        Math.round(resize.initialHeight + (event.clientY - resize.y) / resize.scale)));
      resize.size = {width, height};
      applyWidgetTreeSize(resize.wrapper, {placement:{size:resize.size}});
      event.preventDefault();
      return;
    }
    if (!active || active.pointerId !== event.pointerId) return;
    if (!active.dragging && Math.hypot(event.clientX - active.startX, event.clientY - active.startY) >= 6) {
      active.dragging = true;
      showTargets(active.id);
      scrollFrame = doc.defaultView.requestAnimationFrame(autoScroll);
    }
    active.x = event.clientX;
    active.y = event.clientY;
    if (active.dragging) event.preventDefault();
  }, options);
  doc.addEventListener('pointerup', event => {
    if (resize?.pointerId === event.pointerId) {
      const {id, size} = resize;
      clearResize();
      if (size) editing.onTreeResize(id, size);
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
    if (active?.pointerId === event.pointerId) clear();
    if (resize?.pointerId === event.pointerId) clearResize();
  }, options);
  doc.addEventListener('keydown', event => {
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
      const button = doc.createElement('button');
      button.type = 'button';
      button.className = 'cms-widget-tree-resize';
      button.textContent = '↘';
      button.title = 'Widgetgröße ziehen; per Tastatur Einstellungen öffnen';
      button.setAttribute('aria-label', button.title);
      button.addEventListener('pointerdown', event => resizeDown(event, wrapper, id), options);
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (event.detail === 0) editing.onEdit(id);
      }, options);
      wrapper.append(button);
    },
    destroy() { clearResize(); clear(); events.abort(); },
  };
}
