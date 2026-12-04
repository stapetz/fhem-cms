import { DEFAULT_CANVAS, fitFreeformRect, freeformReadingOrder } from './fcui-freeform-layout.js';
import { measureSchema5Navigation } from './fcui-schema5-navigation-fit.js';
import { pinImageFrame, pinPercentPoint, pinCanvasPoint, validatePinPage } from './pin-layout.js';
import { assetImageUrl } from './asset-contract.js';

export function mountFreeform(root, page, navigation, render, {background, editing, phone, tablet, navigationGrid, columns, grid,
  renderPin, onPresentationChange} = {}) {
  validatePinPage(page, 6);
  const doc = root.ownerDocument;
  const browser = doc.defaultView;
  const box = className => Object.assign(doc.createElement('div'), {className});
  const viewport = box('cms-freeform-viewport');
  const footprint = box('cms-freeform-footprint');
  const compactNavigation = box('cms-freeform-compact-navigation');
  compactNavigation.hidden = true;
  const burger = navigation.querySelector('.cms-nav-burger');
  if (burger) navigation.setAttribute('data-adaptive', '');
  const canvas = box('cms-freeform-canvas');
  const settings = {...DEFAULT_CANVAS, ...page.canvas};
  const pinPage = page.renderAsPins === true;
  const pinMode = pinPage && typeof renderPin === 'function';
  viewport.classList.toggle('cms-freeform-pins', pinPage);
  let imageFrame = pinPage ? pinImageFrame(settings) : null;
  let imageLoader;
  let disposed = false;
  const imageWarning = doc.createElement('p');
  if (pinPage) {
    imageWarning.className = 'cms-pin-image-status';
    imageWarning.setAttribute('role', 'status');
    imageWarning.textContent = background ? 'Grundriss wird geladen …' : 'Kein Grundrissbild. Pin-Positionen beziehen sich auf den Canvas.';
  }
  canvas.style.setProperty('--cms-freeform-snap', `${settings.snapGrid}px`);
  const wrappers = new Map();
  const pinStates = new Map();
  const navBox = box('cms-freeform-navigation');
  let navigationRect = page.navigationRect ?? {x: 0, y: 0, w: settings.width, h: 48};
  if (navigationGrid && columns) {
    const cell = settings.width / columns;
    const {col, row, w, h} = navigationGrid;
    navigationRect = page.navigationRect ?? fitFreeformRect({x: (col - 1) * cell, y: (row - 1) * cell, w: w * cell, h: h * cell}, settings);
  }
  setFreeformBox(navBox, {...navigationRect, z: 10000});
  navBox.append(navigation);
  canvas.append(navBox);
  if (grid) {
    const pane = box('cms-shared-grid-pane');
    pane.append(grid);
    canvas.prepend(pane);
  }
  if (background) {
    const image = `url("${new URL(assetImageUrl(background, browser.location.href), browser.location.href).href}")`;
    const dim = page.backgroundDim ?? 0;
    const shade = dim ? `linear-gradient(rgb(0 0 0 / ${dim}), rgb(0 0 0 / ${dim})), ` : '';
    viewport.style.setProperty('--cms-canvas-image', `${shade}${image}`);
  }
  for (const widget of page.widgets) {
    const wrapper = box('cms-freeform-widget');
    wrapper.dataset.widgetId = widget.id;
    const pin = pinMode && renderPin(widget);
    wrapper.append(render(widget.id, pin));
    if (pinMode) {
      pinStates.set(widget.id, pin);
      wrapper.classList.toggle('cms-freeform-pin', pin);
    }
    setFreeformBox(wrapper, widget.rect);
    wrappers.set(widget.id, wrapper);
    canvas.append(wrapper);
  }
  footprint.append(canvas);
  viewport.append(...(pinPage ? [imageWarning] : []), compactNavigation, footprint);
  root.classList.add('cms-freeform-root');
  root.append(viewport);
  let stacked = null;
  let compact = false;
  let navigationEditing = false;
  let scale = 1;
  const pinPosition = widget => widget.position ?? pinPercentPoint({
    x: widget.rect.x + widget.rect.w / 2, y: widget.rect.y + widget.rect.h / 2,
  }, imageFrame);
  function placePin(widget, position = pinPosition(widget)) {
    const bounds = canvas.getBoundingClientRect();
    const wrapper = wrappers.get(widget.id);
    const point = pinCanvasPoint(position, imageFrame);
    wrapper.style.left = `${point.x}px`;
    wrapper.style.top = `${point.y}px`;
    const rect = wrapper.getBoundingClientRect();
    const dx = rect.width > bounds.width ? bounds.left + bounds.width/2 - (rect.left + rect.width/2)
      : Math.max(bounds.left - rect.left, Math.min(0, bounds.right - rect.right));
    const dy = rect.height > bounds.height ? bounds.top + bounds.height/2 - (rect.top + rect.height/2)
      : Math.max(bounds.top - rect.top, Math.min(0, bounds.bottom - rect.bottom));
    wrapper.style.left = `${point.x + dx / scale}px`;
    wrapper.style.top = `${point.y + dy / scale}px`;
    if (editing && wrapper.classList.contains('cms-widget-selected')) fitWidgetTools(wrapper);
  }
  function placePins() {
    if (!pinMode) return;
    for (const widget of page.widgets) {
      if (!pinStates.get(widget.id)) continue;
      placePin(widget);
    }
  }
  const landscape = browser.matchMedia('(orientation: landscape)');
  const touchTablet = browser.matchMedia('(pointer: coarse) and (min-width: 600px) and (min-height: 600px) and (max-width: 1400px)');
  const touchPhoneLandscape = browser.matchMedia('(pointer: coarse) and (max-width: 1100px) and (max-height: 500px)');
  function navigationFits(byWidth, checkTargets = true) {
    const probe = compact ? navigation.cloneNode(true) : navigation;
    if (compact) {
      probe.inert = true;
      probe.style.visibility = 'hidden';
      probe.removeAttribute('data-compact');
      probe.removeAttribute('data-open');
      navBox.append(probe);
      navBox.hidden = false;
    }
    try {
      if (!checkTargets) {
        const bounds = probe.getBoundingClientRect();
        return [...probe.querySelectorAll('.cms-nav-link')].filter(link => !link.hidden).every(link => {
          const box = link.getBoundingClientRect();
          return box.right <= bounds.right + .5 && box.bottom <= bounds.bottom + .5;
        });
      }
      const required = measureSchema5Navigation(probe, byWidth);
      return required.width <= probe.clientWidth + .5 && required.height <= probe.clientHeight + .5
        && (!checkTargets || (required.minTarget >= 23.99 && required.minFont >= 12));
    } finally {
      if (compact) {
        probe.remove();
        navBox.hidden = true;
      }
    }
  }
  function resize() {
    const mobileDevice = phone || tablet || touchTablet.matches || browser.innerWidth <= 1100;
    const small = !editing && (mobileDevice || viewport.clientWidth < 640);
    const mobilePortrait = small && !landscape.matches;
    const mobileLandscape = small && landscape.matches;
    const fullLandscape = mobileLandscape && mobileDevice && root.closest('body > .cms-shell');
    viewport.classList.toggle('cms-freeform-mobile', small);
    viewport.classList.toggle('cms-freeform-landscape', mobileLandscape);
    viewport.classList.toggle('cms-freeform-landscape-full', Boolean(fullLandscape));
    const width = viewport.clientWidth;
    if (!width) return;
    const stack = (mobilePortrait && (pinPage || settings.mobileBehavior === 'stack'))
      || (Boolean(grid) && mobileLandscape && (phone || (!tablet && touchPhoneLandscape.matches)));
    const byWidth = width / settings.width;
    if (mobileLandscape && !stack) {
      canvas.style.width = `${settings.width}px`;
      canvas.style.transform = `scale(${byWidth})`;
      canvas.style.setProperty('--cms-view-width', `${settings.width}px`);
      canvas.style.setProperty('--cms-landscape-nav-target', `${24 / byWidth}px`);
      viewport.classList.remove('cms-freeform-stack');
    }
    const showBurger = !navigationEditing && Boolean(burger) && (mobilePortrait
      || (mobileLandscape && (stack || !navigationFits(byWidth)))
      || (!small && !navigationFits(byWidth, false)));
    if (showBurger !== compact) {
      const hadFocus = navigation.contains(doc.activeElement);
      compact = showBurger;
      compactNavigation.hidden = !compact;
      navBox.hidden = compact;
      navigation.toggleAttribute('data-compact', compact);
      navigation.removeAttribute('data-open');
      burger.setAttribute('aria-expanded', 'false');
      if (compact) compactNavigation.append(navigation);
      else navBox.append(navigation);
      if (hadFocus) (compact ? burger : navigation.querySelector('.cms-nav-link'))?.focus({preventScroll:true});
    }
    if (stack !== stacked) {
      onPresentationChange?.();
      stacked = stack;
      viewport.classList.toggle('cms-freeform-stack', stack);
      grid?.toggleAttribute('data-responsive', stack);
      grid?.toggleAttribute('data-mobile-layout', stack);
      for (const widget of stack ? freeformReadingOrder(page.widgets) : page.widgets) {
        const node = wrappers.get(widget.id);
        node.hidden = stack && widget.hideOnMobile === true;
        canvas.append(node);
      }
    }
    const top = footprint.getBoundingClientRect().top + browser.scrollY;
    const padding = Number.parseFloat(browser.getComputedStyle(doc.body).paddingBottom) || 0;
    const height = Math.max(1, browser.innerHeight - Math.max(0, top) - padding);
    const viewportTop = viewport.getBoundingClientRect().top + browser.scrollY;
    viewport.style.minHeight = fullLandscape ? `${Math.max(0, browser.innerHeight - viewportTop - padding)}px` : '';
    scale = stack ? 1 : mobilePortrait ? Math.min(byWidth, height / settings.height, 1)
      : small ? byWidth
      : settings.scaling === 'none' ? Math.min(1, editing ? Infinity : byWidth) : byWidth;
    canvas.style.setProperty('--cms-freeform-scale', scale);
    canvas.style.setProperty('--cms-view-width', stack ? `${width}px` : `${settings.width}px`);
    viewport.classList.toggle('cms-freeform-fit', !stack && (small || settings.scaling === 'none'));
    footprint.style.width = stack ? '100%' : `${settings.width * scale}px`;
    footprint.style.height = stack ? 'auto' : `${settings.height * scale}px`;
    canvas.style.width = stack ? '100%' : `${settings.width}px`;
    canvas.style.height = stack ? 'auto' : `${settings.height}px`;
    canvas.style.transform = stack ? '' : `scale(${scale})`;
    if (pinMode) {
      canvas.style.setProperty('--cms-pin-max-width', `${Math.max(48, settings.width * scale)}px`);
      for (const widget of page.widgets) {
        const pin = !stack && renderPin(widget);
        const wrapper = wrappers.get(widget.id);
        if (pinStates.get(widget.id) !== pin) {
          const hadFocus = wrapper.contains(doc.activeElement);
          pinStates.set(widget.id, pin);
          wrapper.classList.toggle('cms-freeform-pin', pin);
          if (!pin) setFreeformBox(wrapper, widget.rect);
          wrapper.replaceChildren(render(widget.id, pin));
          if (hadFocus) { wrapper.tabIndex = -1; wrapper.focus({preventScroll: true}); }
        }
      }
      placePins();
    }
    for (const wrapper of canvas.querySelectorAll(':scope > .cms-widget-selected')) {
      fitWidgetTools(wrapper);
    }
  }
  let frame = null;
  const observer = new browser.ResizeObserver(() => {
    if (frame === null) frame = browser.requestAnimationFrame(() => { frame = null; resize(); });
  });
  observer.observe(viewport);
  observer.observe(compactNavigation);
  if (pinMode) for (const wrapper of wrappers.values()) observer.observe(wrapper);
  landscape.addEventListener('change', resize);
  touchTablet.addEventListener('change', resize);
  touchPhoneLandscape.addEventListener('change', resize);
  browser.addEventListener('resize', resize);
  const navChanges = new browser.MutationObserver(resize);
  navChanges.observe(navigation, {childList:true, subtree:true, characterData:true, attributes:true, attributeFilter:['hidden', 'aria-current']});
  doc.fonts?.addEventListener('loadingdone', resize);
  if (pinPage && background) {
    imageLoader = new browser.Image();
    imageLoader.onload = () => {
      if (disposed) return;
      imageFrame = pinImageFrame(settings, {width: imageLoader.naturalWidth, height: imageLoader.naturalHeight});
      imageWarning.hidden = true;
      viewport.style.setProperty('--cms-pin-image-position', `${imageFrame.x}px ${imageFrame.y}px`);
      viewport.style.setProperty('--cms-pin-image-size', `${imageFrame.w}px ${imageFrame.h}px`);
      resize();
    };
    imageLoader.onerror = () => {
      if (disposed) return;
      imageWarning.hidden = false;
      imageWarning.textContent = 'Grundrissbild konnte nicht geladen werden. Pin-Positionen beziehen sich auf den Canvas.';
      resize();
    };
    imageLoader.src = new URL(assetImageUrl(background, browser.location.href), browser.location.href).href;
  }
  resize();
  return {
    canvas, wrappers, navBox, compactNavigation, navigationRect, getScale: () => scale,
    setNavigationEditing(active) {
      navigationEditing = active;
      resize();
    },
    isPin: id => pinStates.get(id) === true,
    getPinFrame: () => ({...imageFrame}), pinPosition, placePin,
    destroy() {
      disposed = true;
      if (imageLoader) { imageLoader.onload = null; imageLoader.onerror = null; }
      observer.disconnect();
      navChanges.disconnect();
      doc.fonts?.removeEventListener('loadingdone', resize);
      landscape.removeEventListener('change', resize);
      touchTablet.removeEventListener('change', resize);
      touchPhoneLandscape.removeEventListener('change', resize);
      browser.removeEventListener('resize', resize);
      if (frame !== null) browser.cancelAnimationFrame(frame);
      root.classList.remove('cms-freeform-root');
    },
  };
}

export function setFreeformBox(node, {x, y, w, h, z = 1}) {
  Object.assign(node.style, {left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px`, zIndex: z});
}

export function widgetToolsPosition(widget, rect, bounds, clearance) {
  const above = widget.top - clearance - rect.height;
  const below = widget.bottom + clearance;
  const aboveSpace = widget.top - bounds.top;
  const belowSpace = bounds.bottom - widget.bottom;
  let y;
  let placement;
  if (above >= bounds.top) {
    y = above;
    placement = 'above';
  } else if (below + rect.height <= bounds.bottom) {
    y = below;
    placement = 'below';
  } else if (aboveSpace >= belowSpace) {
    y = Math.max(bounds.top, Math.min(above, bounds.bottom - rect.height));
    placement = 'above';
  } else {
    y = Math.max(bounds.top, Math.min(below, bounds.bottom - rect.height));
    placement = 'below';
  }
  const centered = widget.left + (widget.width - rect.width) / 2;
  return {x:Math.max(bounds.left, Math.min(centered, bounds.right - rect.width)), y, placement};
}

export function fitWidgetTools(wrapper) {
  const tools = wrapper.querySelector(':scope > .cms-widget-tools');
  if (!tools) return;
  const browser = wrapper.ownerDocument.defaultView;
  const style = browser.getComputedStyle(wrapper);
  const scale = wrapper.classList.contains('cms-freeform-pin')
    ? 1 : Number.parseFloat(style.getPropertyValue('--cms-freeform-scale')) || 1;
  const clip = wrapper.closest('.cms-freeform-viewport, .cms-shared-grid-pane')?.getBoundingClientRect();
  const bounds = {
    left: Math.max(8, clip?.left ?? 8),
    top: Math.max(8, clip?.top ?? 8),
    right: Math.min(browser.innerWidth - 8, clip?.right ?? browser.innerWidth - 8),
    bottom: Math.min(browser.innerHeight - 8, clip?.bottom ?? browser.innerHeight - 8),
  };
  tools.style.translate = 'none';
  tools.style.maxWidth = 'none';
  tools.style.maxHeight = 'none';
  tools.style.overflow = 'visible';
  tools.style.overflowX = 'visible';
  tools.style.overflowY = 'visible';
  let rect = tools.getBoundingClientRect();
  const availableWidth = Math.max(0, bounds.right - bounds.left);
  if (rect.width > availableWidth) {
    tools.style.maxWidth = `${availableWidth / scale}px`;
    tools.style.overflowX = 'auto';
    tools.style.overflowY = 'hidden';
    rect = tools.getBoundingClientRect();
  }
  const widget = wrapper.getBoundingClientRect();
  if (wrapper.querySelector(':scope > .cms-container-edit')) {
    wrapper.classList.toggle('cms-container-edit-narrow', widget.width < 248);
  }
  const clearance = (Number.parseFloat(style.getPropertyValue('--cms-freeform-handle-target')) || 18) + 4;
  const {x, y, placement} = widgetToolsPosition(widget, rect, bounds, clearance);
  tools.dataset.placement = placement;
  tools.style.translate = `${(x - rect.left) / scale}px ${(y - rect.top) / scale}px`;
}
