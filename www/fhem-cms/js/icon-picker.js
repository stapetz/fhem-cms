import { showCmsModal } from './modal-dialog.js';
// Gemeinsamer Dialog zur Icon-Auswahl; liefert den Icon-Namen, '' für „kein Icon“ oder null bei Abbruch.
const PAGE = 120;
const inlinePickers = new WeakMap();
let pickerSequence = 0;

const STYLE = `
  .cms-ip-dialog { border: 1px solid var(--cms-border, #43564a); border-radius: 1rem; background: var(--cms-surface, #202e27); color: var(--cms-text, #edf4ef);
    padding: 1.25rem; width: min(94vw, 34rem); max-height: 94vh; overflow: auto; font: inherit; }
  .cms-ip-dialog::backdrop { background: var(--cms-backdrop, rgb(0 0 0 / 0.6)); }
  .cms-ip-dialog * { box-sizing: border-box; }
  .cms-ip-dialog .cms-ip-form { display: grid; gap: 0.75rem; }
  .cms-ip-dialog h3 { margin: 0; font-size: 1.1rem; overflow-wrap:anywhere; }
  .cms-ip-dialog input { font: inherit; color: inherit; background: var(--cms-bg, #17211d); border: 1px solid var(--cms-border, #43564a);
    border-radius: 0.5rem; padding: 0.4rem 0.5rem; width: 100%; }
  .cms-ip-dialog input:focus-visible, .cms-ip-dialog button:focus-visible { outline: 2px solid var(--cms-accent, #8fd0a8); outline-offset: 2px; }
  .cms-ip-dialog .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(3.2rem, 1fr)); gap: 0.35rem;
    max-height: 18rem; overflow: auto; }
  .cms-ip-dialog button { font: inherit; color: inherit; cursor: pointer; border: 1px solid var(--cms-border, #43564a);
    border-radius: 0.5rem; background: var(--cms-surface-raised, #2a3b32); padding: 0.35rem 0.7rem; }
  .cms-ip-dialog .grid button { padding: 0.3rem; display: grid; place-items: center; }
  .cms-ip-dialog .grid button[aria-pressed="true"] { background:var(--cms-surface-active,#3d5a49); outline:2px solid var(--cms-accent,#8fd0a8); }
  .cms-ip-dialog .glyph { width: 1.8rem; height: 1.8rem; background-color: var(--cms-accent, #8fd0a8); display: block;
    -webkit-mask: var(--icon-url) center / contain no-repeat; mask: var(--icon-url) center / contain no-repeat; }
  .cms-ip-dialog .hint { margin: 0; color: var(--cms-muted, #a5c9b2); font-size: 0.8rem; }
  .cms-ip-dialog .actions { display: flex; gap: 0.5rem; justify-content: flex-end; }
  .cms-ip-dialog.cms-ip-inline { position:absolute; z-index:10; top:calc(100% + .35rem); left:0;
    box-sizing:border-box; width:min(24rem, calc(100cqi - 2rem)); max-height:min(65vh, 24rem); overflow:hidden;
    padding:.75rem; border-radius:.5rem; box-shadow:0 4px 16px rgb(0 0 0 / .25); text-align:left; }
  .cms-ip-inline .cms-ip-form { max-height:calc(min(65vh, 24rem) - 1.5rem);
    grid-template-rows:auto auto minmax(48px, 1fr) auto auto; }
  .cms-ip-inline .grid { min-height:0; }
  .cms-ip-inline .grid button { min-width:48px; min-height:48px; }
  .cms-ip-inline input, .cms-ip-inline .actions button { min-height:48px; }
`;

export function openIconPicker({ services, title = 'Icon wählen', clearLabel = 'Kein Icon', anchor = null, signal = null, selected = '' }) {
  return new Promise((resolve) => {
    if (signal?.aborted) { resolve(null); return; }
    const inline = Boolean(anchor);
    const doc = anchor?.ownerDocument || document;
    if (inline) inlinePickers.get(doc)?.();
    const dialog = doc.createElement(inline ? 'div' : 'dialog');
    dialog.className = inline ? 'cms-ip-dialog cms-ip-inline' : 'cms-ip-dialog';
    if (inline) {
      dialog.id = `cms-icon-picker-${++pickerSequence}`;
      dialog.setAttribute('role', 'dialog');
    }
    dialog.setAttribute('aria-label', title);
    const formTag = inline ? 'div' : 'form';
    dialog.innerHTML = `
      <style>${STYLE}</style>
      <${formTag} class="cms-ip-form" ${inline ? '' : 'method="dialog" novalidate'}>
        <h3></h3>
        <input type="search" data-filter autocomplete="off" placeholder="Icon suchen" aria-label="Icons filtern">
        <div class="grid" data-grid role="group" aria-label="Icons"></div>
        <p class="hint" data-hint></p>
        <div class="actions"><button type="button" data-clear>Kein Icon</button><button type="button" data-cancel>Abbrechen</button></div>
      </${formTag}>`;
    dialog.querySelector('h3').textContent = title;
    dialog.querySelector('[data-clear]').textContent = clearLabel;
    const $ = (selector) => dialog.querySelector(selector);
    let icons = [];
    let done = false;
    const ownerDialog = inline ? anchor.closest('dialog') : null;

    const finish = (value, restoreFocus = true) => {
      if (done) {
        return;
      }
      done = true;
      signal?.removeEventListener('abort', abort);
      ownerDialog?.removeEventListener('close', ownerClosed);
      if (inline) {
        doc.removeEventListener('pointerdown', outside, true);
        if (inlinePickers.get(doc) === closeInline) inlinePickers.delete(doc);
        anchor.setAttribute('aria-expanded', 'false');
        anchor.removeAttribute('aria-controls');
      }
      if (dialog.open) {
        dialog.close();
      }
      dialog.remove();
      if (inline && restoreFocus && anchor.isConnected && (!ownerDialog || ownerDialog.open)) anchor.focus();
      resolve(value);
    };
    const abort = () => finish(null, false);
    const ownerClosed = () => { if (!ownerDialog.open) finish(null, false); };
    const closeInline = () => finish(null, false);
    const outside = event => {
      const path = event.composedPath();
      if (!path.includes(dialog) && !path.includes(anchor)) finish(null, false);
    };
    const revealInline = () => {
      if (!inline || !dialog.isConnected) return;
      const scroller = ownerDialog || doc.scrollingElement;
      if (!scroller) return;
      const viewport = doc.defaultView.visualViewport;
      const viewportBottom = viewport ? viewport.offsetTop + viewport.height : doc.defaultView.innerHeight;
      const bottom = ownerDialog ? Math.min(ownerDialog.getBoundingClientRect().bottom, viewportBottom) : viewportBottom;
      const overflow = dialog.getBoundingClientRect().bottom - bottom + 8;
      if (overflow > 0) scroller.scrollTop += overflow;
    };

    const render = () => {
      const filter = $('[data-filter]').value.trim().toLowerCase();
      const matches = icons.filter((name) => name.toLowerCase().includes(filter));
      $('[data-grid]').replaceChildren(...matches.slice(0, PAGE).map((name) => {
        const button = doc.createElement('button');
        button.type = 'button';
        button.title = name;
        button.setAttribute('aria-label', name);
        button.setAttribute('aria-pressed', String(name === selected));
        const glyph = doc.createElement('span');
        glyph.className = 'glyph';
        glyph.setAttribute('aria-hidden', 'true');
        glyph.style.setProperty('--icon-url', `url("${services.iconUrl(name)}")`);
        button.append(glyph);
        button.addEventListener('click', () => finish(name));
        return button;
      }));
      $('[data-hint]').textContent = icons.length === 0
        ? 'Keine Icons gefunden.'
        : `${matches.length} Treffer${matches.length > PAGE ? `, die ersten ${PAGE} werden angezeigt – Filter verfeinern` : ''}`;
      revealInline();
    };

    $('[data-filter]').addEventListener('input', render);
    $('[data-clear]').addEventListener('click', () => finish(''));
    $('[data-cancel]').addEventListener('click', () => finish(null));
    if (!inline) $('form').addEventListener('submit', (event) => event.preventDefault());
    dialog.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        finish(null);
      }
    });
    dialog.addEventListener('cancel', (event) => { event.preventDefault(); finish(null); });
    if (inline) {
      anchor.insertAdjacentElement('afterend', dialog);
      anchor.setAttribute('aria-expanded', 'true');
      anchor.setAttribute('aria-controls', dialog.id);
      inlinePickers.set(doc, closeInline);
      doc.addEventListener('pointerdown', outside, true);
      ownerDialog?.addEventListener('close', ownerClosed);
    } else {
      doc.body.append(dialog);
      showCmsModal(dialog);
    }
    signal?.addEventListener('abort', abort, {once:true});
    $('[data-filter]').focus();
    revealInline();
    $('[data-hint]').textContent = 'Icons werden geladen …';
    Promise.resolve().then(() => services.listIcons()).then((list) => {
      if (done) return;
      icons = Array.isArray(list) ? list : [];
      render();
    }, (error) => {
      if (done) return;
      $('[data-hint]').textContent = `Icons nicht verfügbar: ${error.message || 'Fehler'}`;
    });
  });
}
