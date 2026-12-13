import { showCmsModal } from './modal-dialog.js';

export async function showStatisticsConsent(client) {
  let state;
  try {
    state = await client.command(`get ${client.cmsDevice} statisticsconsent`);
  } catch {
    return;
  }
  if (state !== 'unset') return;

  const dialog = document.createElement('dialog');
  dialog.className = 'cms-statistics-consent';
  dialog.setAttribute('aria-labelledby', 'cms-statistics-title');
  dialog.innerHTML = `
    <style>
      .cms-statistics-consent { box-sizing:border-box; width:min(34rem,calc(100vw - 32px)); max-height:90dvh;
        overflow:auto; padding:24px; border:1px solid var(--cms-border,#43564a); border-radius:20px;
        color:var(--cms-text,#edf4ef); background:var(--cms-dialog-surface,var(--cms-surface,#202e27)); font:inherit; }
      .cms-statistics-consent * { box-sizing:border-box; }
      .cms-statistics-consent h2 { margin:0 0 12px; font-size:1.25rem; }
      .cms-statistics-consent p { line-height:1.5; }
      .cms-statistics-consent label { display:flex; align-items:flex-start; gap:12px; margin:18px 0; line-height:1.45; }
      .cms-statistics-consent input { flex:none; width:24px; height:24px; margin:0; accent-color:var(--cms-accent,#64d2ff); }
      .cms-statistics-consent .actions { display:flex; flex-wrap:wrap; justify-content:flex-end; gap:10px; }
      .cms-statistics-consent button { min-height:48px; padding:8px 14px; border:1px solid var(--cms-border,#43564a);
        border-radius:12px; color:inherit; background:var(--cms-surface-raised,#2a3b32); font:inherit; cursor:pointer; }
      .cms-statistics-consent button:focus-visible, .cms-statistics-consent input:focus-visible {
        outline:2px solid var(--cms-accent,#64d2ff); outline-offset:3px; }
      .cms-statistics-consent button:disabled { opacity:.55; cursor:default; }
      .cms-statistics-consent [role=status] { min-height:1.4em; color:var(--cms-danger,#ff6961); }
    </style>
    <h2 id="cms-statistics-title">Freiwillige Nutzungsstatistik</h2>
    <p>Die Übermittlung ist freiwillig und standardmäßig ausgeschaltet. Nichts wird gesendet, solange du nicht ausdrücklich zustimmst.</p>
    <p>Die anonymen Abrufzahlen helfen uns, die Nutzung besser einzuschätzen, Wartungsaufwand zu planen und die Weiterentwicklung an dem auszurichten, was der FHEM-Community wirklich nützt.</p>
    <p>Mit deiner Zustimmung ruft dieses CMS-Device einmal täglich ein kleines Statistik-Asset von GitHub ab. Dabei werden keine FHEM-Geräte, Readings, Konfigurationen oder eindeutigen Installationskennungen übertragen.</p>
    <p>GitHub kann die abrufende IP-Adresse technisch sehen. Der Zähler erfasst Abrufe, nicht eindeutige Installationen; mehrere CMS-Devices können daher mehrere Abrufe erzeugen.</p>
    <form>
      <label><input type="checkbox" name="consent"><span>Ich stimme der täglichen Statistikabfrage zu.</span></label>
      <p role="status" aria-live="polite"></p>
      <div class="actions">
        <button type="button" data-decline>Nicht zustimmen</button>
        <button type="submit" data-accept disabled>Zustimmen</button>
      </div>
    </form>`;

  const form = dialog.querySelector('form');
  const checkbox = form.elements.consent;
  const accept = dialog.querySelector('[data-accept]');
  const decline = dialog.querySelector('[data-decline]');
  const status = dialog.querySelector('[role=status]');
  checkbox.addEventListener('change', () => { accept.disabled = !checkbox.checked; });
  const save = async consent => {
    accept.disabled = true;
    decline.disabled = true;
    status.textContent = 'Entscheidung wird gespeichert …';
    try {
      await client.setCommand(client.cmsDevice, 'statisticsconsent', consent ? '1' : '0');
    } catch {
      status.textContent = 'Entscheidung konnte nicht gespeichert werden. Die Statistik bleibt ausgeschaltet.';
    }
    dialog.close();
  };
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (checkbox.checked) void save(true);
  });
  decline.addEventListener('click', () => { void save(false); });

  document.body.append(dialog);
  showCmsModal(dialog);
  await new Promise(resolve => dialog.addEventListener('close', resolve, {once:true}));
  dialog.remove();
}