/**
 * "Install as an app" (PWA).
 *
 * The button is always on the page (the dock pill and the row in the mobile menu) and only
 * goes away inside the installed app. One tap should end in the browser's own install window:
 *   - the browser has already offered (`beforeinstallprompt`) → we open its window straight away;
 *   - no offer, but the browser has the Web Install API (`navigator.install`, Chrome/Edge 158+ on
 *     desktop, Android to follow) → we open its window straight away, on a first visit too;
 *   - it has not offered YET — Chrome offers only after the page has loaded AND the visitor has
 *     tapped once and spent about 30 seconds on the site (https://web.dev/articles/install-criteria;
 *     desktop test browsers skip that rule, phones do not) — the card says it is getting ready, shows
 *     progress and, when the offer lands, opens the window itself if the tap is still fresh, or shows
 *     a single "Install" button;
 *   - the app is already on this device (getInstalledRelatedApps): say so, there is nothing to offer;
 *   - iOS Safari has no such event and cannot be installed from a page: Share → Add to Home Screen;
 *   - anything else (Firefox, desktop Safari, a browser that stays silent): its own menu.
 * "Not now" only closes the card — the button stays. Add ?installcheck to any address to see, on the
 * device itself, what the browser has done (src/scripts/install-check.ts).
 */
import { track } from './analytics';

const KEY = 'ua:install';
/** Chrome's engagement rule: at least this long viewing the site before it offers an install. */
const ENGAGEMENT_MS = 30000;
/** Silent this long after both the engagement time and `load` have passed: it will not offer. */
const SLACK_MS = 8000;
/** Never keep someone on "getting ready" longer than this, however slow the page. */
const MAX_WAIT_MS = 60000;

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Pane = 'native' | 'waiting' | 'installed' | 'ios' | 'manual';

const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};
const remember = (v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, v);
  } catch {
    /* private mode: the choice lasts for this page only */
  }
};

/** Already running as an installed app (Android/Chrome) or from the home screen (iOS). */
const standalone =
  matchMedia('(display-mode: standalone)').matches ||
  matchMedia('(display-mode: minimal-ui)').matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

const isIOS =
  /iphone|ipad|ipod/i.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS 13+ reports as Mac

/** Chromium browsers (Chrome, Edge, Samsung Internet…) are the ones that can offer an install to a page. */
const canOffer = 'onbeforeinstallprompt' in window;

/**
 * The Web Install API (Chrome and Edge 158+ on desktop; Android is planned, and this picks it up by
 * itself the day it ships): `navigator.install()` opens the browser's install window for THIS page
 * straight from a tap — no offer to wait for, so no 30-second engagement rule.
 */
const nav = navigator as Navigator & {
  install?: (options?: { manifest: string; manifestId?: string }) => Promise<unknown>;
  getInstalledRelatedApps?: () => Promise<unknown[]>;
};
const canInstallDirectly = typeof nav.install === 'function';
/** A rejection faster than a person can read and close a dialog means the window never opened. */
const QUICK_REJECT_MS = 700;

/**
 * Wires every `[data-install]` on the page — there are two: the pill in the bottom-left dock and
 * the row inside the mobile menu sheet. The deferred install event is shared, so both offers
 * replay the same browser prompt.
 */
function init() {
  const roots = [...document.querySelectorAll<HTMLElement>('[data-install]')];
  if (!roots.length) return; // the offer is a bonus, never fatal

  let deferred: BeforeInstallPromptEvent | null = null;
  let used = false; // an offer can be shown once; the browser does not repeat it on the same page view
  let loadedAt: number | null = document.readyState === 'complete' ? 0 : null;
  addEventListener('load', () => (loadedAt = performance.now()), { once: true });
  let offeredAt: number | null = null;
  /** the browser has not offered yet, but still may (performance.now() counts from the start of this page) */
  const offerMayCome = () => canOffer && !used && (loadedAt === null || performance.now() < Math.max(ENGAGEMENT_MS, loadedAt) + SLACK_MS);
  /** null = the browser cannot tell; true = the app is installed on this device, so it will never offer */
  let alreadyInstalled: boolean | null = null;

  const wired = roots
    .map((root) => {
      const pill = root.querySelector<HTMLButtonElement>('[data-install-open]');
      const card = root.querySelector<HTMLElement>('[data-install-card]');
      const native = root.querySelector<HTMLElement>('[data-install-native]');
      const waiting = root.querySelector<HTMLElement>('[data-install-waiting]');
      const installed = root.querySelector<HTMLElement>('[data-install-already]');
      const ios = root.querySelector<HTMLElement>('[data-install-ios]');
      const manual = root.querySelector<HTMLElement>('[data-install-manual]');
      if (!pill || !card || !native || !waiting || !installed || !ios || !manual) return null;
      return { root, pill, card, native, waiting, installed, ios, manual };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  if (!wired.length) return;
  type Offer = (typeof wired)[number];

  const setPane = (self: Offer, pane: Pane) => {
    self.native.hidden = pane !== 'native';
    self.waiting.hidden = pane !== 'waiting';
    self.installed.hidden = pane !== 'installed';
    self.ios.hidden = pane !== 'ios';
    self.manual.hidden = pane !== 'manual';
  };

  const openCard = (self: Offer, pane: Pane) => {
    setPane(self, pane);
    self.card.hidden = false;
    self.pill.setAttribute('aria-expanded', 'true');
  };

  const closeCard = (self: Offer) => {
    self.card.hidden = true;
    self.pill.setAttribute('aria-expanded', 'false');
  };

  const closeAll = (except?: Offer) => {
    for (const self of wired) if (self !== except) closeCard(self);
  };

  let timer: number | undefined;
  const stopWaiting = () => {
    clearInterval(timer);
    timer = undefined;
  };
  /** While "getting ready" is on screen: give up to the browser-menu route once no offer can come. */
  const wait = (self: Offer) => {
    stopWaiting();
    const started = performance.now();
    // the bar fills until about when the browser should be ready: the engagement time, or soon after load
    const left = Math.max(ENGAGEMENT_MS + 1500 - started, 5000);
    self.waiting.style.setProperty('--install-wait', `${Math.round(left / 100) / 10}s`);
    timer = window.setInterval(() => {
      if (self.card.hidden || self.waiting.hidden) return stopWaiting();
      if (offerMayCome() && performance.now() - started < MAX_WAIT_MS) return;
      stopWaiting();
      setPane(self, 'manual');
      track('install_not_offered');
    }, 400);
  };

  /** Open the browser's install window. False when it could not be opened (no offer, or the tap is stale). */
  const ask = async (): Promise<boolean> => {
    const ev = deferred;
    if (!ev) return false;
    deferred = null;
    used = true;
    closeAll(); // the browser's window takes over; prompt() only settles once the visitor answers it
    try {
      await ev.prompt(); // called synchronously from the tap: the browser requires a fresh gesture
    } catch {
      deferred = ev; // keep the offer for the card's own Install button
      used = false;
      return false;
    }
    const { outcome } = await ev.userChoice;
    track('install_choice', { outcome });
    // accepted → the browser fires `appinstalled` next; dismissed → the button simply stays
    return true;
  };

  let installing = false; // the browser's window is open: a second tap must not start another request
  /**
   * Open the browser's install window with the Web Install API. Must be the first thing a tap does:
   * anything awaited before `navigator.install()` loses the tap and the browser refuses.
   *   done      → installed (or already installed and opened)
   *   dismissed → the visitor closed the window
   *   failed    → the window never opened (old manifest, policy, an error): fall back to the card
   */
  const direct = (): Promise<'done' | 'dismissed' | 'failed'> => {
    const started = performance.now();
    let request: Promise<unknown>;
    try {
      request = nav.install!();
    } catch {
      return Promise.resolve('failed');
    }
    installing = true;
    closeAll();
    return request
      .then(
        () => 'done' as const,
        (e: { name?: string }) => (e?.name === 'AbortError' && performance.now() - started > QUICK_REJECT_MS ? ('dismissed' as const) : ('failed' as const)),
      )
      .finally(() => (installing = false));
  };

  /** Installed (or running as the app): no offer anywhere. */
  const hide = () => {
    for (const self of wired) {
      self.root.setAttribute('data-installed', '');
      closeCard(self);
    }
  };

  const show = () => {
    for (const self of wired) self.root.removeAttribute('data-installed');
  };

  for (const self of wired) {
    const { root, pill, card } = self;

    pill.addEventListener('click', async () => {
      if (!card.hidden) {
        closeCard(self);
        return;
      }
      if (installing) return;
      closeAll(self);
      const variant = root.dataset.installVariant ?? 'pill';
      // One tap, the browser's own install window, by whichever road this browser has. Our card
      // appears only when the browser can open nothing yet.
      if (deferred) {
        track('install_open', { variant, mode: 'prompt' });
        if (!(await ask())) openCard(self, 'native');
        return;
      }
      if (canInstallDirectly) {
        track('install_open', { variant, mode: 'direct' });
        const outcome = await direct();
        if (outcome !== 'failed') {
          track('install_choice', { outcome: outcome === 'done' ? 'accepted' : 'dismissed', via: 'direct' });
          if (outcome === 'done') {
            remember('installed');
            hide();
          }
          return;
        }
        if (deferred) {
          openCard(self, 'native'); // the offer arrived meanwhile: one more tap on Install
          return;
        }
      }
      const pane: Pane = isIOS ? 'ios' : alreadyInstalled ? 'installed' : offerMayCome() ? 'waiting' : 'manual';
      openCard(self, pane);
      if (pane === 'waiting') wait(self);
      track('install_open', { variant, mode: pane });
    });

    root.querySelector('[data-install-confirm]')?.addEventListener('click', async () => {
      if (!(await ask())) openCard(self, deferred ? 'native' : 'manual');
    });

    for (const later of root.querySelectorAll('[data-install-dismiss]')) {
      later.addEventListener('click', () => {
        track('install_dismissed');
        closeCard(self);
        pill.focus();
      });
    }

    root.querySelector('[data-install-close]')?.addEventListener('click', () => {
      closeCard(self);
      pill.focus();
    });

    document.addEventListener('click', (e) => {
      if (!root.contains(e.target as Node)) closeCard(self);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !card.hidden) {
        closeCard(self);
        pill.focus();
      }
    });
  }

  addEventListener('beforeinstallprompt', async (e) => {
    e.preventDefault(); // we ask from our own button, not the browser's infobar
    deferred = e as BeforeInstallPromptEvent;
    offeredAt = performance.now();
    used = false;
    alreadyInstalled = false;
    // the browser only offers an install when the app is NOT installed: forget an old "installed"
    if (read() === 'installed') remember(null);
    if (!standalone) show();

    // someone tapped before the browser was ready and is still looking at our card: finish the job
    const pending = wired.find((s) => !s.card.hidden && (!s.waiting.hidden || !s.manual.hidden));
    if (!pending) return;
    stopWaiting();
    // a tap stays "fresh" for a few seconds; after that the browser wants a new one
    const auto = !pending.waiting.hidden && (navigator.userActivation?.isActive ?? false);
    track('install_ready', { auto });
    if (auto && (await ask())) return;
    openCard(pending, 'native');
  });

  addEventListener('appinstalled', () => {
    remember('installed');
    hide();
    track('installed');
  });

  // inside the installed app, or on a browser we last saw install it: nothing to offer
  if (standalone || read() === 'installed') hide();

  // installed but being browsed in a tab: Chrome will never offer, so say why instead of "use the menu"
  // (needs "related_applications" in the manifest; Chrome on Android answers it)
  nav
    .getInstalledRelatedApps?.()
    .then((apps) => {
      if (offeredAt !== null) return;
      alreadyInstalled = apps.length > 0;
      if (!alreadyInstalled) return;
      const pending = wired.find((s) => !s.card.hidden && (!s.waiting.hidden || !s.manual.hidden));
      if (!pending) return;
      stopWaiting();
      setPane(pending, 'installed');
    })
    .catch(() => {});

  if (new URLSearchParams(location.search).has('installcheck')) {
    void import('./install-check').then((m) => m.showInstallCheck(() => ({ offeredAt, alreadyInstalled, standalone, canOffer, canInstallDirectly })));
  }
}

init();
