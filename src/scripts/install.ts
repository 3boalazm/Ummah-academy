/**
 * "Install as an app" (PWA).
 *
 * The button is always on the page (the dock pill and the row in the mobile menu) and only
 * goes away inside the installed app. One tap should end in the browser's own install window:
 *   - the browser has already offered (`beforeinstallprompt`) → we open its window straight away;
 *   - it has not offered YET — Chrome only does so after the page has finished loading, which is
 *     ten seconds or more on a slow phone — the card says it is getting ready and, when the offer
 *     lands, opens the window itself if the tap is still fresh, or shows a single "Install" button;
 *   - iOS Safari has no such event and cannot be installed from a page: Share → Add to Home Screen;
 *   - anything else (Firefox, desktop Safari, a browser that stays silent): its own menu.
 * "Not now" only closes the card — the button stays.
 */
import { track } from './analytics';

const KEY = 'ua:install';
/** Chrome offers the install about a second after `load`; silent this long after it, it will not. */
const GRACE_AFTER_LOAD_MS = 8000;
/** Never keep someone on "getting ready" longer than this, however slow the page. */
const MAX_WAIT_MS = 45000;

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Pane = 'native' | 'waiting' | 'ios' | 'manual';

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
  /** the browser has not offered yet, but still may */
  const offerMayCome = () => canOffer && !used && (loadedAt === null || performance.now() - loadedAt < GRACE_AFTER_LOAD_MS);

  const wired = roots
    .map((root) => {
      const pill = root.querySelector<HTMLButtonElement>('[data-install-open]');
      const card = root.querySelector<HTMLElement>('[data-install-card]');
      const native = root.querySelector<HTMLElement>('[data-install-native]');
      const waiting = root.querySelector<HTMLElement>('[data-install-waiting]');
      const ios = root.querySelector<HTMLElement>('[data-install-ios]');
      const manual = root.querySelector<HTMLElement>('[data-install-manual]');
      if (!pill || !card || !native || !waiting || !ios || !manual) return null;
      return { root, pill, card, native, waiting, ios, manual };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
  if (!wired.length) return;
  type Offer = (typeof wired)[number];

  const setPane = (self: Offer, pane: Pane) => {
    self.native.hidden = pane !== 'native';
    self.waiting.hidden = pane !== 'waiting';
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
      closeAll(self);
      const variant = root.dataset.installVariant ?? 'pill';
      if (deferred) {
        track('install_open', { variant, mode: 'prompt' });
        // one tap, the browser's own window — our card only if it refuses to open
        if (!(await ask())) openCard(self, 'native');
        return;
      }
      const pane: Pane = isIOS ? 'ios' : offerMayCome() ? 'waiting' : 'manual';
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
    used = false;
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
}

init();
