const nativeSubtitle = new Set(['smart-card', 'fhem-switch', 'fhem-container', 'network-map', 'sat-receiver']);

export function usesNativeSubtitle(type) {
  return nativeSubtitle.has(type);
}

export function mountWidgetSubtitle(element, widget) {
  if (usesNativeSubtitle(widget.type) || !element.shadowRoot) return;
  const root = element.shadowRoot;
  let subtitle = widget.subtitle || '';
  let observer;
  const update = () => {
    const tile = root.querySelector('.tile');
    if (!tile) return;
    observer?.disconnect();
    observer = null;
    let node = root.querySelector('[data-common-subtitle]');
    if (!node && subtitle) {
      if (!root.querySelector('[data-common-subtitle-style]')) {
        const style = document.createElement('style');
        style.dataset.commonSubtitleStyle = '';
        style.textContent = `[data-common-subtitle] { flex: none; min-width: 0; font-size: .75rem; line-height: 1.2; font-weight: 400; font-family: inherit;
          color: var(--cms-muted, #a5c9b2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }`;
        root.append(style);
      }
      node = document.createElement('div');
      node.dataset.commonSubtitle = '';
      const header = tile.querySelector('header');
      if (header) header.after(node);
      else tile.prepend(node);
    }
    if (node) {
      node.textContent = subtitle;
      node.hidden = !subtitle;
    }
  };
  let prototype = Object.getPrototypeOf(element);
  while (prototype && !Object.getOwnPropertyDescriptor(prototype, 'config')) prototype = Object.getPrototypeOf(prototype);
  const descriptor = prototype && Object.getOwnPropertyDescriptor(prototype, 'config');
  if (!descriptor?.set) throw new Error('Widget unterstützt keine Konfiguration');
  Object.defineProperty(element, 'config', {
    configurable: true,
    get: () => descriptor.get?.call(element),
    set: value => {
      descriptor.set.call(element, value);
      subtitle = value?.subtitle || '';
      update();
    },
  });
  if (!root.querySelector('.tile')) {
    observer = new MutationObserver(update);
    observer.observe(root, {childList:true});
  }
  update();
}
