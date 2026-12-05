let host;
let timer;
let viewport;

function positionToast() {
  if (!host) return;
  const left = Math.max(0, viewport?.offsetLeft || 0) + 12;
  const bottom = Math.max(0, window.innerHeight - ((viewport?.offsetTop || 0) + (viewport?.height || window.innerHeight))) + 12;
  const width = Math.max(1, (viewport?.width || window.innerWidth) - 24);
  host.style.left = `max(${left}px, env(safe-area-inset-left))`;
  host.style.bottom = `max(${bottom}px, env(safe-area-inset-bottom))`;
  host.style.setProperty('--toast-width', `${width}px`);
}

function removeToast() {
  viewport?.removeEventListener('resize', positionToast);
  viewport?.removeEventListener('scroll', positionToast);
  viewport = null;
  host?.remove();
  host = null;
}

export function showWidgetCommandToast(device, command, value) {
  if (typeof document === 'undefined' || !document.body) return;
  if (!host?.isConnected) {
    removeToast();
    viewport = window.visualViewport;
    host = document.createElement('div');
    host.dataset.cmsCommandToast = '';
    host.setAttribute('popover', 'manual');
    host.style.cssText = 'position:fixed;inset:auto;margin:0;padding:0;border:0;background:transparent;overflow:visible;z-index:2147483647;pointer-events:none;max-width:var(--toast-width,calc(100vw - 24px))';
    const root = host.attachShadow({mode:'open'});
    const style = document.createElement('style');
    style.textContent = '.message{box-sizing:border-box;max-width:min(28rem,var(--toast-width,calc(100vw - 24px)));padding:.7rem 1rem;border:1px solid #9a2020;border-radius:.4rem;background:#b42318;color:#fff;font:500 14px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;overflow-wrap:anywhere;box-shadow:0 4px 16px #0004}';
    const message = document.createElement('div');
    message.className = 'message';
    message.setAttribute('role', 'status');
    message.setAttribute('aria-live', 'polite');
    root.append(style, message);
    document.body.append(host);
    viewport?.addEventListener('resize', positionToast);
    viewport?.addEventListener('scroll', positionToast);
  }
  positionToast();
  const safeCommand = String(command || '').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128);
  const sensitive = /(?:password|passwd|passphrase|secret|token|apikey|api[_-]?key|credential)/i.test(safeCommand);
  const displayCommand = sensitive ? `${safeCommand.split(/\s/)[0]} [geschützt]` : safeCommand;
  const displayValue = sensitive || value === undefined || value === null || value === ''
    ? '' : ` ${String(value).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128)}`;
  host.shadowRoot.querySelector('.message').textContent =
    `Gesendet: ${String(device).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128)} · ${displayCommand}${displayValue} (Bestätigung offen)`;
  if (typeof host.showPopover === 'function' && !host.matches(':popover-open')) host.showPopover();
  window.clearTimeout(timer);
  timer = window.setTimeout(removeToast, 4000);
}