const openPickers = new WeakMap();
let pickerSequence = 0;

export function openReadingPicker(select) {
  const doc = select.ownerDocument;
  openPickers.get(doc)?.();
  const panel = doc.createElement('div');
  panel.className = 'cms-reading-picker';
  panel.id = `cms-reading-picker-${++pickerSequence}`;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Reading auswählen');
  panel.innerHTML = `<style>
    .cms-reading-picker { box-sizing:border-box; display:grid; gap:.5rem; padding:.75rem;
      border:1px solid var(--cms-border,#43564a); border-radius:.75rem;
      background:var(--cms-surface,#202e27); color:var(--cms-text,#edf4ef); }
    .cms-reading-picker * { box-sizing:border-box; }
    .cms-reading-picker input, .cms-reading-picker button { font:inherit; color:inherit; min-height:48px; }
    .cms-reading-picker input { width:100%; padding:.4rem .5rem; border:1px solid var(--cms-border,#43564a);
      border-radius:.5rem; background:var(--cms-bg,#17211d); }
    .cms-reading-picker .list { max-height:16rem; overflow:auto; border:1px solid var(--cms-border,#43564a);
      border-radius:.5rem; background:var(--cms-bg,#17211d); }
    .cms-reading-picker .list button { display:block; width:100%; text-align:left; border:0;
      background:transparent; padding:.4rem .5rem; overflow-wrap:anywhere; cursor:pointer; }
    .cms-reading-picker .list button[aria-pressed=true] { background:var(--cms-surface-active,#3d5a49); }
    .cms-reading-picker .actions { display:flex; justify-content:flex-end; }
    .cms-reading-picker .actions button { border:1px solid var(--cms-border,#43564a); border-radius:.5rem;
      background:var(--cms-surface-raised,#2a3b32); padding:.35rem .7rem; cursor:pointer; }
    .cms-reading-picker :is(input,button):focus-visible { outline:2px solid var(--cms-accent,#8fd0a8); outline-offset:2px; }
    .cms-reading-picker p { margin:0; }
  </style><input type="search" aria-label="Reading suchen" placeholder="Reading suchen" autocomplete="off">
    <div class="list" aria-label="Readings"></div>
    <p role="status"></p><div class="actions"><button type="button">Abbrechen</button></div>`;
  const input = panel.querySelector('input');
  const list = panel.querySelector('.list');
  const status = panel.querySelector('[role=status]');
  const ownerDialog = select.closest('dialog');
  const close = (restoreFocus = false) => {
    ownerDialog?.removeEventListener('close', ownerClosed);
    doc.removeEventListener('pointerdown', outside, true);
    panel.remove();
    select.setAttribute('aria-expanded', 'false');
    select.removeAttribute('aria-controls');
    if (openPickers.get(doc) === close) openPickers.delete(doc);
    if (restoreFocus && select.isConnected && (!ownerDialog || ownerDialog.open)) select.focus();
  };
  const outside = event => {
    const path = event.composedPath();
    if (!path.includes(panel) && !path.includes(select)) close();
  };
  const ownerClosed = () => { if (!ownerDialog.open) close(); };
  const render = () => {
    const terms = input.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
    const options = [...select.options].filter(option => !option.matches(':disabled')
      && terms.every(term => option.textContent.toLocaleLowerCase().includes(term)));
    list.replaceChildren(...options.map(option => {
      const button = doc.createElement('button');
      button.type = 'button';
      button.setAttribute('aria-pressed', String(option.value === select.value));
      button.textContent = option.textContent;
      button.addEventListener('click', () => {
        if (!select.isConnected || select.matches(':disabled')) {
          status.textContent = 'Das Reading-Feld ist nicht mehr verfügbar.';
          return;
        }
        select.value = option.value;
        select.dispatchEvent(new Event('input', {bubbles:true}));
        select.dispatchEvent(new Event('change', {bubbles:true}));
        close(true);
      });
      return button;
    }));
    status.textContent = `${options.length} Readings`;
  };
  panel.addEventListener('click', event => {
    event.stopPropagation();
    if (event.target.closest('button')) event.preventDefault();
  });
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  });
  input.addEventListener('input', render);
  panel.querySelector('.actions button').addEventListener('click', () => close(true));
  ownerDialog?.addEventListener('close', ownerClosed);
  doc.addEventListener('pointerdown', outside, true);
  select.insertAdjacentElement('afterend', panel);
  select.setAttribute('aria-expanded', 'true');
  select.setAttribute('aria-controls', panel.id);
  openPickers.set(doc, close);
  render();
  input.focus();
}

export function bindReadingSearch(select) {
  if (select.dataset.readingSearch !== undefined) return;
  select.dataset.readingSearch = '';
  select.setAttribute('aria-expanded', 'false');
  select.addEventListener('mousedown', event => {
    if (event.button === 0) {
      event.preventDefault();
      select.focus();
    }
  });
  select.addEventListener('click', event => {
    event.preventDefault();
    if (!select.matches(':disabled')) openReadingPicker(select);
  });
  select.addEventListener('keydown', event => {
    if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
      event.preventDefault();
      if (!select.matches(':disabled')) openReadingPicker(select);
    }
  });
}
