import { createSchema5Grid, schema5GridItems } from './fcui-schema5-layout.js';
import { createWidgetElement, dataFor, isLiveWidget } from './widget-factory.js';
import { cmsPageCanvas, cmsPageNavigationRect, isFreeform, resizeFreeformPage } from './fcui-freeform-layout.js';
import { fitWidgetTools, mountFreeform } from './fcui-freeform-view.js';
import { mountFreeformEditor } from './fcui-freeform-edit.js';
import '../components/cms-pin-badge.js';
import { pinKeepsCard, pinPresentation } from './pin-presentation.js';
import { createPinWidgetPopup } from './pin-widget-popup.js';
import { pinBehavior, pinCommand } from './pin-behavior.js';
import { mountPinEditor } from './pin-editor.js';
import { evaluateCondition } from './condition.js';
import { lookupValue } from './freehtml.js';
import { isEventInPopup } from './modal-dialog.js';
import { applyWidgetTreeSize, createWidgetTree } from './widget-tree.js';
import { mountWidgetTreeDrag } from './widget-tree-drag.js';

export function mountSchema5Widgets(GridStack, root, config, pageId, navigation, services, snapshots, editing) {
  if (!navigation || !services || typeof services !== 'object' || !(snapshots instanceof Map)) {
    throw new Error('Navigation, Widget-Dienste und Snapshot-Map erforderlich');
  }
  schema5GridItems(config, pageId);
  root.style.setProperty('--cms-widget-title-align', config.settings.titleAlign || 'left');
  const sourcePage = config.pages.find((item) => item.id === pageId);
  const commonCanvas = cmsPageCanvas(config);
  const pixel = isFreeform(sourcePage);
  const page = pixel ? structuredClone(sourcePage) : sourcePage;
  if (pixel && commonCanvas) {
    if (page.canvas.width !== commonCanvas.width || page.canvas.height !== commonCanvas.height) {
      resizeFreeformPage(page, commonCanvas.width, commonCanvas.height);
    }
    page.canvas = commonCanvas;
    page.navigationRect = cmsPageNavigationRect(config);
  }
  const widgets = new Map(page.widgets.map((widget) => [widget.id, widget]));
  const tree = Number(config.schemaVersion) === 7 ? createWidgetTree(page.widgets) : null;
  const elements = new Map();
  const treeWrappers = new Map();
  let currentSnapshots = snapshots;
  let currentStale = null;
  const createCard = id => {
    const widget = widgets.get(id);
    const widgetServices = widget.type === 'fhem-link' ? { ...services,
      pages: config.pages.map(({ id, title }) => ({ id, title })) } : services;
    const vehicleServices = widget.type === 'fhem-volvoconnect' ? {...widgetServices,
      GridStack,
      cardGrid: () => ({columns:Number(config.settings.gridColumns),
        rowHeight:gridRoot.gridstack?.getCellHeight()
          ?? root.getBoundingClientRect().width / Number(config.settings.gridColumns)})} : widgetServices;
    const elementServices = widget.type === 'network-map' && typeof editing?.onEdit === 'function' ? {...vehicleServices,
      openNetworkSettings: routerDevice => { if (!root.inert) editing.onEdit(id, {routerDevice}); }} : vehicleServices;
    const activeServices = widget.type === 'sat-receiver' && (editing || preview)
      ? {...elementServices, editing:true} : elementServices;
    const element = createWidgetElement(widget, activeServices, currentSnapshots, true);
    if (widget.type === 'fhem-slideshow' && editing) element.setAttribute('editing', '');
    if (isLiveWidget(widget)) element.stale = currentStale;
    if (widget.type === 'fhem-volvoconnect' && editing) {
      element.services = { ...vehicleServices, editing:true,
        showGrid:editing.showGrid,
        ...(typeof editing.onPopupSettings === 'function'
          ? {savePopupSettings: settings => editing.onPopupSettings(id, settings)} : {}) };
    }
    return element;
  };
  const popup = createPinWidgetPopup(root, createCard);
  const params = new URLSearchParams(root.ownerDocument?.defaultView?.location?.search ?? globalThis.window?.location?.search);
  const preview = params.get('cms-page-settings-preview') === '1';
  const addContainerEditButton = (wrapper, widget) => {
    if (!editing || widget?.type !== 'fhem-container') return;
    const button = root.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'cms-container-edit';
    button.textContent = '✎';
    button.title = `Container „${widget.title || widget.id}“ auswählen`;
    button.setAttribute('aria-label', button.title);
    button.addEventListener('pointerdown', event => event.stopPropagation());
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (root.inert) return;
      if (wrapper.classList.contains('cms-widget-tree-child')) wrapper.click();
      else if (wrapper.classList.contains('grid-stack-item'))
        selectGridWidget(wrapper.classList.contains('cms-widget-selected') ? null : wrapper);
      else wrapper.querySelector(':scope > .cms-widget-drag')?.click();
    });
    wrapper.append(button);
  };
  const createWidget = (id, pin = false) => {
    const widget = widgets.get(id);
    const element = pin ? root.ownerDocument.createElement('cms-pin-badge') : createCard(id);
    if (!pin && widget.type === 'fhem-container') element.tabIndex = 0;
    if (pin) {
      if (editing) element.inert = true;
      element.presentation = pinPresentation(widget, Boolean(currentStale), currentSnapshots, services);
      element.directAction = !preview && !editing && pinBehavior(widget) !== 'open';
      element.addEventListener('pin-open', () => {
        if (!preview && !editing && !root.inert) popup.open(widget);
      });
      element.addEventListener('pin-action', async () => {
        if (preview || editing || root.inert || !element.isConnected || element.busy) return;
        if (currentStale) {
          popup.open(widget);
          return;
        }
        element.busy = true;
        element.setAttribute('aria-busy', 'true');
        try {
          const action = pinCommand(widget, currentSnapshots);
          if (!action) {
            popup.open(widget);
            return;
          }
          await services.setCommand(action.device, action.command);
        } catch (error) {
          if (element.isConnected && !destroyed) {
            element.feedback = 'Schalten fehlgeschlagen';
            popup.showError(widget, error);
          }
        } finally {
          element.busy = false;
          element.removeAttribute('aria-busy');
        }
      });
    }
    elements.set(id, element);
    const node = tree?.nodes.get(id);
    if (node?.slots.size) {
      for (const slot of node.slots.keys()) {
        for (const child of tree.children(id,slot)) {
          const wrapper = root.ownerDocument.createElement('div');
          wrapper.className = 'cms-widget-tree-child';
          wrapper.dataset.widgetId = child.widget.id;
          wrapper.slot = slot;
          treeWrappers.set(child.widget.id,wrapper);
          applyWidgetTreeSize(wrapper, child.widget);
          wrapper.append(createWidget(child.widget.id));
          if (editing) {
            wrapper.tabIndex = 0;
            wrapper.setAttribute('role', 'group');
            wrapper.setAttribute('aria-label', `${child.widget.title || child.widget.id} bearbeiten`);
            wrapper.addEventListener('click', event => {
              event.stopPropagation();
              if (event.target.closest?.('.cms-widget-tools,.cms-widget-tree-resize')) return;
              const selected = wrapper.classList.contains('cms-widget-selected');
              const additive = event.ctrlKey || event.metaKey || event.altKey || event.shiftKey
                || root.hasAttribute('data-tree-multi-select');
              const selectedChildren = [...root.querySelectorAll('.cms-widget-tree-child.cms-widget-selected')];
              if (!additive || !selectedChildren.length
                || selectedChildren.some(other => other.parentElement !== wrapper.parentElement || other.slot !== wrapper.slot)) {
                selectGridWidget(null);
                wrapper.dispatchEvent(new CustomEvent('cms-widget-tree-select', {bubbles:true}));
              }
              wrapper.classList.toggle('cms-widget-selected', !selected);
              treeDrag?.select(!selected ? wrapper : null);
              wrapper.closest?.('.cms-freeform-widget,.grid-stack-item')
                ?.classList.toggle('cms-widget-tree-active', !selected);
              root.dispatchEvent(new CustomEvent('cms-tree-selection-change'));
            });
            wrapper.addEventListener('keydown', event => {
              if (event.target !== wrapper || !['Enter', ' '].includes(event.key)) return;
              event.preventDefault();
              wrapper.dispatchEvent(new MouseEvent('click', {bubbles:true, ctrlKey:event.ctrlKey,
                metaKey:event.metaKey, altKey:event.altKey, shiftKey:event.shiftKey}));
            });
            const controls = root.ownerDocument.createElement('div');
            controls.className = 'cms-widget-tools';
            const edit = root.ownerDocument.createElement('button');
            edit.type = 'button';
            edit.className = 'cms-widget-config';
            edit.textContent = '✎';
            edit.title = 'Widget einstellen';
            edit.setAttribute('aria-label', edit.title);
            edit.addEventListener('click', () => editing.onEdit(child.widget.id));
            controls.append(edit);
            if (typeof editing.onDuplicate === 'function') {
              const duplicate = root.ownerDocument.createElement('button');
              duplicate.type = 'button';
              duplicate.className = 'cms-widget-duplicate';
              duplicate.textContent = '⧉';
              duplicate.title = `Widget „${child.widget.title || child.widget.id}“ duplizieren`;
              duplicate.setAttribute('aria-label', duplicate.title);
              duplicate.disabled = page.widgets.length >= 200;
              duplicate.addEventListener('click', () => editing.onDuplicate(child.widget.id));
              controls.append(duplicate);
            }
            if (page.renderAsPins !== true && typeof editing.onMove === 'function') {
              const move = root.ownerDocument.createElement('button');
              move.type = 'button';
              move.className = 'cms-widget-move';
              move.textContent = '⇄';
              move.title = `Widget „${child.widget.title || child.widget.id}“ auf andere Seite verschieben`;
              move.setAttribute('aria-label', move.title);
              move.addEventListener('click', () => editing.onMove(child.widget.id));
              controls.append(move);
            }
            if (typeof editing.onDelete === 'function') {
              const remove = root.ownerDocument.createElement('button');
              remove.type = 'button';
              remove.className = 'cms-widget-delete';
              remove.textContent = '×';
              remove.title = tree.nodes.get(child.widget.id)?.slots.size
                ? 'Widget und Unterwidgets löschen' : 'Widget löschen';
              remove.setAttribute('aria-label', remove.title);
              remove.addEventListener('click', () => editing.onDelete(child.widget.id));
              controls.append(remove);
            }
            wrapper.append(controls);
            addContainerEditButton(wrapper, child.widget);
          }
          element.append(wrapper);
        }
      }
    }
    return element;
  };
  const previewDevice = params.get('mode') === 'preview' && params.get('cms-device');
  const mobilePreview = previewDevice === 'mobile' || previewDevice === 'tablet';
  const phonePortraitPreview = previewDevice === 'mobile';
  const gridRoot = !pixel && commonCanvas ? root.ownerDocument.createElement('div') : root;
  if (gridRoot !== root) gridRoot.className = 'grid-stack cms-schema5-grid cms-shared-canvas-grid';
  const framePage = pixel ? {
    ...page,
    widgets:tree ? page.widgets.filter(widget => tree.nodes.get(widget.id).widget.placement?.parent === undefined)
      : page.widgets,
  } : commonCanvas && {
    canvas: commonCanvas, widgets: [],
    navigationRect: cmsPageNavigationRect(config),
  };
  const frame = framePage ? mountFreeform(root, framePage, navigation, createWidget, {
    background: services.freeformBackground, editing,
    phone: previewDevice === 'mobile', tablet: previewDevice === 'tablet',
    navigationGrid: config.navigation.grid, columns: Number(config.settings.gridColumns),
    grid: pixel ? undefined : gridRoot,
    renderPin: pixel && page.renderAsPins === true ? widget => !pinKeepsCard(widget) : undefined,
    onPresentationChange: () => popup.close(),
  }) : null;
  const freeform = pixel ? frame : null;
  const viewConfig = editing || pixel ? config : {
    ...config,
    pages: config.pages.map((entry) => entry !== page ? entry : {
      ...page, widgets: [...page.widgets].sort((a, b) => a.grid.row - b.grid.row || a.grid.col - b.grid.col),
    }),
  };
  const grid = pixel ? null : createSchema5Grid(GridStack, gridRoot, viewConfig, pageId, (id, wrapper) => {
    if (id === '__nav') {
      wrapper.className += ' cms-responsive-navigation';
      if (frame) {
        wrapper.classList.add('cms-shared-navigation-placeholder');
        return root.ownerDocument.createElement('span');
      }
      return navigation;
    }
    if (!editing) {
      const { w, h } = widgets.get(id).grid;
      wrapper.style.setProperty('--cms-widget-fraction', String(Math.max(0.25, Number(w) / Number(config.settings.gridColumns))));
      wrapper.style.setProperty('--cms-widget-padding', `${100 * Number(h) / Number(w)}%`);
    }
    return createWidget(id);
  }, Boolean(editing));
  if (!editing && !frame) {
    root.setAttribute('data-responsive', '');
    const touchDevice = window.matchMedia?.('(pointer: coarse)').matches;
    if (mobilePreview) {
      root.setAttribute('data-mobile-preview', '');
    }
    if (mobilePreview || touchDevice) root.setAttribute('data-mobile-layout', '');
  }
  let destroyed = false;
  const selectGridWidget = selected => {
    treeDrag?.select(null);
    for (const wrapper of root.querySelectorAll('.cms-widget-tree-active')) {
      wrapper.classList.remove('cms-widget-tree-active');
    }
    for (const wrapper of root.querySelectorAll('.cms-widget-tree-child.cms-widget-selected')) {
      wrapper.classList.remove('cms-widget-selected');
    }
    for (const wrapper of gridRoot.children) {
      if (wrapper !== selected && wrapper.classList.contains('cms-widget-selected')
        && wrapper.contains(root.ownerDocument.activeElement)) root.ownerDocument.activeElement.blur();
      wrapper.classList.toggle('cms-widget-selected', wrapper === selected);
    }
    if (selected) fitWidgetTools(selected);
  };
  const gridKeys = new AbortController();
  root.addEventListener('cms-tree-clear-selection', () => selectGridWidget(null), {signal:gridKeys.signal});
  let gridDrag, gridDragStart;
  const treeDrag = tree && [...tree.nodes.values()].some(node => node.slots.size) && editing && page.renderAsPins !== true
    && typeof editing.onTreeMove === 'function' && typeof editing.onTreeError === 'function'
    ? mountWidgetTreeDrag({root, page, tree, elements, wrappers:treeWrappers, frame, gridRoot, grid, editing}) : null;
  let treeSelectionTools;
  if (treeDrag && !frame) {
    treeSelectionTools = root.ownerDocument.createElement('div');
    treeSelectionTools.className = 'cms-toolbar cms-tree-selection-tools';
    const count = root.ownerDocument.createElement('output');
    count.setAttribute('aria-live', 'polite');
    const button = root.ownerDocument.createElement('button');
    button.type = 'button';
    button.className = 'cms-button';
    const refresh = () => {
      const selected = root.querySelectorAll('.cms-widget-tree-child.cms-widget-selected').length;
      const active = root.hasAttribute('data-tree-multi-select') || selected > 1;
      count.textContent = `${selected} Widgets ausgewählt`;
      button.textContent = active ? 'Auswahl aufheben' : 'Mehrfachauswahl';
      button.setAttribute('aria-pressed', String(active));
    };
    button.addEventListener('click', () => {
      if (root.hasAttribute('data-tree-multi-select')) {
        root.removeAttribute('data-tree-multi-select');
        selectGridWidget(null);
      } else root.setAttribute('data-tree-multi-select', '');
      refresh();
    }, {signal:gridKeys.signal});
    root.addEventListener('cms-tree-selection-change', refresh, {signal:gridKeys.signal});
    treeSelectionTools.append(count, button);
    (editing.groupToolbarHost || root).append(treeSelectionTools);
    refresh();
  }
  const addTreeDrag = (controls, id) => {
    if (!treeDrag) return;
    const handle = root.ownerDocument.createElement('button');
    handle.type = 'button';
    handle.className = 'cms-widget-tree-drag';
    handle.textContent = '↕';
    handle.title = 'In Container oder auf Seite ziehen; per Tastatur Widget einstellen';
    handle.setAttribute('aria-label', handle.title);
    treeDrag.add(handle, id);
    controls.append(handle);
  };
  if (treeDrag) {
    for (const [id, wrapper] of treeWrappers) {
      const tools = wrapper.querySelector(':scope > .cms-widget-tools');
      tools.setAttribute('popover', 'manual');
      addTreeDrag(tools, id);
      if (typeof editing.onTreeResize === 'function') treeDrag.addResize(wrapper, id);
    }
  }
  if (editing) root.ownerDocument.defaultView.addEventListener('scroll', () => {
    for (const wrapper of root.querySelectorAll('.cms-widget-selected:not(.cms-widget-tree-child)')) {
      fitWidgetTools(wrapper);
    }
  }, {capture: true, passive: true, signal: gridKeys.signal});
  if (editing) root.ownerDocument.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !event.defaultPrevented && !root.inert
      && !isEventInPopup(event)) {
      if (gridDrag) gridDrag.cancelled = true;
      selectGridWidget(null);
      root.removeAttribute('data-tree-multi-select');
      root.dispatchEvent(new CustomEvent('cms-tree-selection-change'));
    }
  }, {signal: gridKeys.signal});
  if (frame && editing && treeDrag) root.addEventListener('click', event => {
    if (event.target.closest?.('.cms-widget-tree-child,.cms-widget-tools,.cms-container-edit,.cms-freeform-handles,.cms-freeform-properties')) return;
    selectGridWidget(null);
  }, {capture:true, signal:gridKeys.signal});
  if (grid && editing && !frame) root.ownerDocument.defaultView.addEventListener('resize', () => {
    const selected = gridRoot.querySelector(':scope > .grid-stack-item.cms-widget-selected');
    if (selected) fitWidgetTools(selected);
  }, {signal: gridKeys.signal});
  if (editing) {
    if (grid) gridRoot.classList.toggle('cms-grid-editable', true);
    const entries = pixel ? Array.from(freeform.wrappers)
      : Array.from(gridRoot.children, wrapper => [wrapper.gridstackNode?.id, wrapper])
        .filter(([id]) => !frame || id !== '__nav');
    if (frame) entries.unshift(['__nav', frame.navBox]);
    for (const [id, wrapper] of entries) {
      const widget = widgets.get(id);
      addContainerEditButton(wrapper, widget);
      const gridItem = Boolean(grid && wrapper !== frame?.navBox);
      if (gridItem) {
        wrapper.addEventListener('click', event => {
          if (event.target.closest?.('.cms-widget-tools,.ui-resizable-handle,a:not([aria-current])') || wrapper.classList.contains('ui-draggable-dragging')) return;
          if (event.target.closest?.('a[aria-current]')) event.preventDefault();
          selectGridWidget(wrapper.classList.contains('cms-widget-selected') ? null : wrapper);
          if (wrapper.classList.contains('cms-widget-selected')) wrapper.querySelector('.cms-widget-drag')?.focus({preventScroll: true});
        });
      }
      const controls = document.createElement('div');
      controls.className = 'cms-widget-tools';
      const drag = document.createElement('button');
      drag.type = 'button';
      drag.className = gridItem ? 'cms-widget-drag cms-grid-widget-drag' : 'cms-widget-drag';
      if (!gridItem) drag.dataset.dir = 'move';
      drag.title = `${widget?.title || widget?.id || 'Navigation'} verschieben`;
      drag.setAttribute('aria-label', drag.title);
      if (gridItem) {
        drag.addEventListener('pointerdown', event => {
          gridDragStart = {wrapper, x:event.clientX, y:event.clientY, box:wrapper.getBoundingClientRect()};
        });
        drag.addEventListener('keydown', event => {
          const delta = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[event.key];
          if (!delta || !wrapper.classList.contains('cms-widget-selected')) return;
          event.preventDefault();
          const {x, y, w} = wrapper.gridstackNode;
          const next = {x: x + delta[0], y: y + delta[1]};
          if (next.x < 0 || next.y < 0 || next.x + w > grid.getColumn()) return;
          grid.update(wrapper, next);
          editing.onChange(grid.save(false));
        });
      }
      wrapper.append(drag);
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'cms-widget-config';
      edit.textContent = '✎';
      edit.title = widget ? 'Widget einstellen' : 'Navigation einstellen';
      edit.setAttribute('aria-label', edit.title);
      edit.addEventListener('click', () => editing.onEdit(id));
      controls.append(edit);
      if (widget) addTreeDrag(controls, id);
      if (widget && typeof editing.onDuplicate === 'function') {
        const duplicate = document.createElement('button');
        duplicate.type = 'button';
        duplicate.className = 'cms-widget-duplicate';
        duplicate.textContent = '⧉';
        duplicate.title = `Widget „${widget.title || widget.id}“ duplizieren`;
        duplicate.setAttribute('aria-label', duplicate.title);
        duplicate.disabled = page.widgets.length >= 200;
        duplicate.addEventListener('click', () => editing.onDuplicate(id));
        controls.append(duplicate);
      }
      if (widget && (!widget.placement || (tree?.nodes.get(id)?.slots.size && !widget.placement.parent))
        && (!widget.responsive || tree?.nodes.get(id)?.slots.size)
        && typeof editing.onMove === 'function') {
        const move = document.createElement('button');
        move.type = 'button';
        move.className = 'cms-widget-move';
        move.textContent = '⇄';
        move.title = 'Auf andere Seite verschieben';
        move.setAttribute('aria-label', move.title);
        move.addEventListener('click', () => editing.onMove(id));
        controls.append(move);
      }
      if (widget && typeof editing.onDelete === 'function') {
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'cms-widget-delete';
        remove.textContent = '×';
        remove.title = `Widget „${widget.title || widget.id}“ löschen`;
        remove.setAttribute('aria-label', remove.title);
        remove.addEventListener('click', () => editing.onDelete(id));
        controls.append(remove);
      }
      wrapper.append(controls);
      if (gridItem) {
        const size = document.createElement('span');
        size.className = 'cms-widget-dimensions';
        size.hidden = true;
        wrapper.append(size);
      }
    }
    grid?.setStatic(false);
    grid?.on('resizestart resize', (_event, wrapper) => {
      fitWidgetTools(wrapper);
      const size = wrapper.querySelector('.cms-widget-dimensions');
      if (!size) return;
      size.hidden = false;
      size.textContent = `${wrapper.offsetWidth} × ${wrapper.offsetHeight} px`;
    });
    grid?.on('resizestop', (_event, wrapper) => {
      const size = wrapper.querySelector('.cms-widget-dimensions');
      if (size) size.hidden = true;
    });
    grid?.on('dragstart', (event, wrapper) => {
      const start = gridDragStart?.wrapper === wrapper ? gridDragStart
        : {x:event.clientX, y:event.clientY, box:wrapper.getBoundingClientRect()};
      gridDragStart = undefined;
      const {box} = start;
      gridDrag = {id:wrapper.gridstackNode?.id, wrapper, items:grid.save(false), box,
        grabX:(start.x - box.left) / box.width, grabY:(start.y - box.top) / box.height,
        startX:start.x, startY:start.y, surface:gridRoot.getBoundingClientRect(), locked:[]};
      if (treeDrag && widgets.has(gridDrag.id)) {
        // GridStack otherwise pushes a drop target away before the pointer reaches it.
        for (const item of gridRoot.children) {
          if (item === wrapper || widgets.get(item.gridstackNode?.id)?.type !== 'fhem-container') continue;
          gridDrag.locked.push({item, locked:Boolean(item.gridstackNode.locked)});
          grid.update(item, {locked:true});
        }
      }
    });
    grid?.on('drag', (event) => {
      if (treeDrag && gridDrag && widgets.has(gridDrag.id))
        treeDrag.markTarget(gridDrag.id, event.clientX, event.clientY);
    });
    grid?.on('dragstop resizestop', (event) => {
      if (destroyed) return;
      treeDrag?.clearTarget();
      const selected = gridRoot.querySelector(':scope > .grid-stack-item.cms-widget-selected');
      if (selected) fitWidgetTools(selected);
      if (event.type === 'dragstop' && treeDrag && gridDrag && widgets.has(gridDrag.id)) {
        const {id, wrapper, items, box, grabX, grabY, startX, startY, surface:startSurface, locked, cancelled} = gridDrag;
        gridDrag = undefined;
        for (const entry of locked) grid.update(entry.item, {locked:entry.locked});
        if (cancelled) {
          queueMicrotask(() => { if (!destroyed) grid.load(items); });
          return;
        }
        let target;
        let failure;
        try {
          target = treeDrag.containerTarget(id, event.clientX, event.clientY, box.width, box.height, grabX, grabY);
        } catch (error) { failure = error; }
        if (target || failure) {
          queueMicrotask(() => {
            if (destroyed) return;
            grid.load(items);
            if (failure) editing.onTreeError(failure);
            else editing.onTreeMove(id, target);
          });
          return;
        }
        if (locked.length) {
          const original = items.find(item => item.id === id);
          const surface = gridRoot.getBoundingClientRect();
          const scale = surface.width / gridRoot.offsetWidth;
          const colWidth = surface.width / grid.getColumn();
          const rowHeight = grid.getCellHeight() * scale;
          const x = Math.max(0, Math.min(grid.getColumn() - (original.w ?? 1),
            (original.x ?? 0) + Math.round((event.clientX - startX + startSurface.left - surface.left) / colWidth)));
          const y = Math.max(0, (original.y ?? 0) + Math.round(
            (event.clientY - startY + startSurface.top - surface.top) / rowHeight));
          // Replay ordinary page drops without the temporary locks, preserving GridStack's collision handling.
          queueMicrotask(() => {
            if (destroyed) return;
            grid.load(items);
            grid.update(wrapper, {x,y});
            editing.onChange(grid.save(false));
          });
          return;
        }
      }
      editing.onChange(grid.save(false));
    });
  }
  const stopEditor = frame && editing?.onFreeformChange
    ? mountFreeformEditor(root, framePage, frame, editing, navigation, true, treeDrag) : null;
  if (treeDrag && editing?.selectedTreeWidgets?.length > 1) {
    const restored = editing.selectedTreeWidgets.map(id => treeWrappers.get(id)).filter(Boolean);
    if (restored.length === editing.selectedTreeWidgets.length
      && restored.every(wrapper => wrapper.parentElement === restored[0].parentElement && wrapper.slot === restored[0].slot)) {
      selectGridWidget(null);
      restored[0].dispatchEvent(new CustomEvent('cms-widget-tree-select', {bubbles:true}));
      for (const wrapper of restored) wrapper.classList.add('cms-widget-selected');
      restored[0].closest('.cms-freeform-widget,.grid-stack-item')?.classList.add('cms-widget-tree-active');
      treeDrag.select(restored.at(-1));
      root.setAttribute('data-tree-multi-select', '');
      root.dispatchEvent(new CustomEvent('cms-tree-selection-change'));
    }
  }
  const stopPinEditor = freeform && editing?.onFreeformChange && !editing.onFreeformChanges
    ? mountPinEditor(root, page, freeform, editing) : null;
  const responsiveAbort = new AbortController();
  const updateVisibility = () => {
    const phonePortrait = phonePortraitPreview || root.ownerDocument?.defaultView?.matchMedia?.(
      '(max-width: 600px) and (orientation: portrait)')?.matches === true;
    for (const [id, widget] of widgets) {
      const wrapper = treeWrappers.get(id) || (pixel ? freeform.wrappers.get(id)
        : elements.get(id)?.closest?.('.grid-stack-item'));
      if (!wrapper) continue;
      const result = widget.visibility
        ? evaluateCondition(widget.visibility.condition, (device, reading) => lookupValue(currentSnapshots, device, reading))
        : true;
      const responsiveHidden = phonePortrait && widget.responsive?.phonePortrait?.hidden === true;
      const collapseHidden = result !== true && widget.visibility?.mode === 'collapse'
        && (pixel || phonePortrait);
      const conditionHidden = result !== true && widget.visibility?.mode !== 'keep-space'
        && (widget.visibility?.mode !== 'collapse' || collapseHidden);
      if (treeWrappers.has(id)) {
        wrapper.hidden = responsiveHidden || conditionHidden;
        wrapper.style.visibility = result !== true && !conditionHidden ? 'hidden' : '';
        wrapper.setAttribute('aria-hidden', String(wrapper.hidden || result !== true));
      } else {
        wrapper.hidden = responsiveHidden;
      }
      wrapper.toggleAttribute('data-condition-inactive', result !== true);
      wrapper.toggleAttribute('data-condition-collapse', result !== true && widget.visibility?.mode === 'collapse');
      wrapper.toggleAttribute('data-condition-editor', Boolean(editing) && result !== true);
      if (!editing && result !== true) popup.closeWidget(id);
    }
    if (tree) {
      for (const node of tree.nodes.values()) {
        if (!node.slots.size) continue;
        const container = elements.get(node.widget.id);
        container.phonePortrait = phonePortrait;
        for (const slot of node.slots.keys()) {
          for (const [order, child] of tree.children(node.widget.id,slot,phonePortrait).entries()) {
            treeWrappers.get(child.widget.id).style.order = String(order);
          }
        }
        container.requestUpdate();
      }
    }
    treeDrag?.refresh();
  };
  const browser = root.ownerDocument?.defaultView;
  browser?.addEventListener?.('resize', updateVisibility, {signal:responsiveAbort.signal});
  browser?.addEventListener?.('orientationchange', updateVisibility, {signal:responsiveAbort.signal});
  updateVisibility();
  return {
    measureGrid() {
      if (!grid || !editing) return undefined;
      const bounds = gridRoot.getBoundingClientRect();
      const scale = frame?.getScale() ?? 1;
      const boxes = new Map(Array.from(gridRoot.children).flatMap(wrapper => {
        const id = wrapper.gridstackNode?.id;
        if (!widgets.has(id)) return [];
        const box = wrapper.getBoundingClientRect();
        return [[id, {x: (box.left - bounds.left) / scale, y: (box.top - bounds.top) / scale, w: box.width / scale, h: box.height / scale}]];
      }));
      return {width: bounds.width / scale, height: bounds.height / scale, boxes};
    },
    lock() {
      if (destroyed) return;
      root.inert = true;
      // Gridstack must finish its pointer-stop cleanup before DD is disabled.
      queueMicrotask(() => {
        if (destroyed) return;
        grid?.enableMove(false);
        grid?.enableResize(false);
      });
    },
    update(nextSnapshots, staleSince = null) {
      if (destroyed) throw new Error('Raster wurde bereits entfernt');
      if (!(nextSnapshots instanceof Map)) throw new Error('Snapshot-Map erforderlich');
      currentSnapshots = nextSnapshots;
      currentStale = staleSince;
      const updateElement = (id, element) => {
        const widget = widgets.get(id);
        if (element.localName === 'cms-pin-badge') {
          element.presentation = pinPresentation(widget, Boolean(staleSince), nextSnapshots, services);
        } else if (isLiveWidget(widget)) {
          element.data = dataFor(widget, nextSnapshots);
          element.stale = staleSince;
        }
      };
      for (const [id, widget] of widgets) {
        updateElement(id, elements.get(id));
      }
      updateVisibility();
      popup.update(updateElement);
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      popup.close();
      treeDrag?.destroy();
      treeSelectionTools?.remove();
      root.removeAttribute('data-tree-multi-select');
      gridKeys.abort();
      responsiveAbort.abort();
      grid?.destroy(false);
      if (grid) root.style.removeProperty?.('height');
      stopEditor?.();
      stopPinEditor?.();
      frame?.destroy();
      if (!editing) {
        root.removeAttribute('data-responsive');
        root.removeAttribute('data-mobile-preview');
        root.removeAttribute('data-mobile-layout');
      }
      root.replaceChildren();
      if (editing) {
        gridRoot.classList.toggle('cms-grid-editable', false);
        root.inert = false;
      }
      elements.clear();
    },
  };
}
