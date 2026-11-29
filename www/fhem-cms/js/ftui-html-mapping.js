import { checkSource, extractDevices, sanitize } from './freehtml.js';
import { isValidSetCommand } from './set-command.js';

const name = value => typeof value === 'string' && /^[A-Za-z0-9_.-]{1,128}$/.test(value)
  && !['.', '..'].includes(value);

export class FtuiHtmlMappingError extends Error {}

export function captureFtuiHtml(element) {
  const copy = element.cloneNode(true);
  if (copy.matches('script,iframe,object,embed,form,link,meta')) return undefined;
  if (copy.querySelector('script,iframe,object,embed,form') || [...copy.querySelectorAll('*'), copy]
    .some(node => [...node.attributes].some(attr => /^on/i.test(attr.name)))) copy.setAttribute('data-type', 'untranslated-runtime');
  copy.querySelectorAll('script,iframe,object,embed,form,link,meta').forEach(node => node.remove());
  for (const node of [copy, ...copy.querySelectorAll('*')]) {
    if (node.getAttribute('data-type') === 'push' && [...node.attributes].some(attr => attr.name.startsWith('data-')
      && !['data-type', 'data-device', 'data-set'].includes(attr.name))) node.setAttribute('data-type', 'untranslated-action');
    for (const attr of [...node.attributes]) {
      if (!['class', 'style', 'title', 'data-type', 'data-device', 'data-get', 'data-set'].includes(attr.name)
        || (attr.name.startsWith('data-') && !name(attr.value))) node.removeAttribute(attr.name);
    }
  }
  return copy.outerHTML.length <= 50000 ? copy.outerHTML : undefined;
}

export function translateFtuiHtml(source) {
  if (typeof source !== 'string' || source.length > 50000) throw new FtuiHtmlMappingError('HTML-Quelle fehlt oder überschreitet 50000 Zeichen');
  const template = document.createElement('template'); template.innerHTML = source;
  const warnings = new Set();
  if (template.content.querySelector('script,iframe,object,embed,form,[onclick]')) warnings.add('HTML_RUNTIME_REQUIRES_REVIEW');
  template.content.querySelectorAll('script,iframe,object,embed,form,link,meta').forEach(node => node.remove());
  for (const sourceNode of template.content.querySelectorAll('*')) {
    let node = sourceNode;
    for (const attr of [...node.attributes]) if (/^on/i.test(attr.name)) node.removeAttribute(attr.name);
    const type = node.getAttribute('data-type');
    const device = node.getAttribute('data-device'), reading = node.getAttribute('data-get');
    if (type === 'label' && name(device) && name(reading)) {
      node.textContent = `{{${device}:${reading}}}`;
    } else if (type === 'label' && (device !== null || reading !== null)) {
      warnings.add('HTML_RUNTIME_REQUIRES_REVIEW');
    } else if (type === 'push') {
      const command = node.getAttribute('data-set');
      const complexAction = [...node.attributes].some(attr => attr.name.startsWith('data-')
        && !['data-type', 'data-device', 'data-set'].includes(attr.name));
      if (!complexAction && name(device) && isValidSetCommand(command)) {
        const button = document.createElement('button');
        button.textContent = node.textContent || command;
        for (const key of ['class', 'style', 'title']) {
          if (node.hasAttribute(key)) button.setAttribute(key, node.getAttribute(key));
        }
        node.replaceWith(button); node = button;
        node.setAttribute('set-device', device); node.setAttribute('set-cmd', command);
      } else warnings.add('HTML_RUNTIME_REQUIRES_REVIEW');
    } else if (type && type !== 'label') {
      warnings.add('HTML_RUNTIME_REQUIRES_REVIEW');
    }
    for (const attr of [...node.attributes]) {
      if (attr.name.startsWith('data-') && !attr.name.startsWith('data-cms-')) node.removeAttribute(attr.name);
    }
  }
  if (checkSource(template.innerHTML)) warnings.add('HTML_RUNTIME_REQUIRES_REVIEW');
  const output = document.createElement('div'); output.append(sanitize(template.innerHTML));
  const html = output.innerHTML;
  const error = checkSource(html);
  if (error) throw new FtuiHtmlMappingError(`Übersetztes HTML verletzt den Freies-HTML-Vertrag: ${error}`);
  if (!output.textContent.trim() && !output.querySelector('svg,img')) throw new FtuiHtmlMappingError('Kein übersetzbarer HTML-Inhalt; manuell nacharbeiten oder Element auslassen');
  return { html, devices: extractDevices(html), warnings: [...warnings] };
}
