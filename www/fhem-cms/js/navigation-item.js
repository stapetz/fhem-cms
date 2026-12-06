import { ICON_NAME } from './fhem-client.js';

export function renderNavigationItem(link, page, item, iconUrl) {
  const label = item.label || page.title;
  const display = ['icon', 'both'].includes(item.display) && ICON_NAME.test(item.icon || '') ? item.display : 'text';
  const url = display !== 'text' && typeof iconUrl === 'function' ? iconUrl(item.icon) : '';
  link.setAttribute('aria-label', label);
  link.title = label;
  if (url) {
    const icon = document.createElement('span');
    icon.className = 'cms-nav-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.style.setProperty('--cms-nav-icon-url', `url(${JSON.stringify(url)})`);
    link.append(icon);
  }
  if (display !== 'icon' || !url) {
    if (!url) link.textContent = label;
    else {
      const text = document.createElement('span');
      text.className = 'cms-nav-text';
      text.textContent = label;
      link.append(text);
    }
  }
}