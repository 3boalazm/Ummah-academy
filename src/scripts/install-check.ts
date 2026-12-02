/**
 * "Why does my phone not offer the install?" — add ?installcheck to any address and a small panel
 * shows, on the device itself, everything the browser decides from. Loaded only when asked for
 * (a dynamic import from install.ts); never part of a normal visit. Nothing is sent anywhere.
 */
export interface InstallFacts {
  offeredAt: number | null;
  alreadyInstalled: boolean | null;
  standalone: boolean;
  canOffer: boolean;
  /** navigator.install exists: the install window opens from a tap with no waiting */
  canInstallDirectly: boolean;
}

const secs = (ms: number) => `${Math.round(ms / 1000)}s`;

export function showInstallCheck(facts: () => InstallFacts): void {
  const box = document.createElement('pre');
  box.setAttribute('data-install-check', '');
  box.dir = 'ltr';
  box.style.cssText =
    'position:fixed;z-index:2147483647;inset-inline:8px;top:8px;margin:0;padding:12px 14px;border-radius:14px;background:#1e1530;color:#fff;font:12px/1.65 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word;box-shadow:0 10px 30px rgb(0 0 0 / .35)';
  document.body.append(box);

  let manifest = '…';
  // the browser reads the manifest without cookies: check that exact request from this device
  fetch('/manifest.webmanifest', { credentials: 'omit', cache: 'no-store' })
    .then(async (r) => {
      const type = r.headers.get('content-type') ?? '';
      let name = '';
      try {
        name = (await r.json()).short_name ?? '';
      } catch {
        name = 'NOT JSON';
      }
      manifest = `${r.status} ${type.split(';')[0]} ${name}`;
    })
    .catch((e: Error) => (manifest = `failed: ${e.message}`));

  const draw = () => {
    const f = facts();
    const ua = navigator.userAgent.match(/(SamsungBrowser|EdgA|OPR|CriOS|Chrome|Firefox|Version)\/[\d.]+/g)?.join(' ') ?? navigator.userAgent.slice(0, 60);
    const webview = /; wv\)|FBAN|FBAV|Instagram|Line\/|WhatsApp/i.test(navigator.userAgent);
    box.textContent = [
      'INSTALL CHECK (screenshot this)',
      `on this page: ${secs(performance.now())}`,
      `browser: ${ua}${webview ? '  [in-app browser]' : ''}`,
      `instant install (navigator.install): ${f.canInstallDirectly ? 'YES' : 'no, this browser lacks it'}`,
      `can offer installs: ${f.canOffer ? 'yes' : 'no'}`,
      `offer received: ${f.offeredAt === null ? 'not yet' : `yes, at ${secs(f.offeredAt)}`}`,
      `already installed: ${f.alreadyInstalled === null ? 'unknown' : f.alreadyInstalled ? 'YES' : 'no'}`,
      `running as app: ${f.standalone ? 'yes' : 'no'}`,
      `manifest (no cookies): ${manifest}`,
      `service worker: ${navigator.serviceWorker?.controller ? 'active' : 'not yet'}`,
      'Tip: tap the page once and wait 40s.',
    ].join('\n');
  };
  draw();
  setInterval(draw, 1000);
}
