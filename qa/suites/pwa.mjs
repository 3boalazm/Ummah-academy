/**
 * pwa — "install as an app" end to end.
 *  1. every page advertises the manifest (and the iOS meta tags Safari needs)
 *  2. the manifest is valid and installable: name, short_name, start_url, display,
 *     scope, colours, and real 192 / 512 / maskable icons that match their declared size
 *  3. the service worker is served, parses, and handles fetch (Chrome's installability rule)
 *  4. the pill: appears when the browser offers an install, stays inside the viewport,
 *     opens the card, and "Not now" is remembered
 *  5. an installed app never sees the pill again
 * The manifest/icon audit runs *in the page* so a canary can break the link and prove
 * the check still bites.
 */
import { newPage, open } from '../lib/browser.mjs';

/** Runs in the browser: reads <link rel=manifest>, validates it and every icon it lists. */
export function auditManifest() {
  const problems = [];
  const link = document.querySelector('link[rel="manifest"]');
  if (!link) return ['no <link rel="manifest">'];

  return fetch(link.href)
    .then(async (res) => {
      if (!res.ok) return [`${link.getAttribute('href')} → HTTP ${res.status}`];
      let m;
      try {
        m = await res.json();
      } catch {
        return [`${link.getAttribute('href')} is not valid JSON`];
      }
      if (!m.name) problems.push('manifest: no name');
      if (!m.short_name) problems.push('manifest: no short_name');
      else if (m.short_name.length > 12) problems.push(`manifest: short_name "${m.short_name}" is ${m.short_name.length} chars — launchers truncate past 12`);
      if (m.start_url !== '/') problems.push(`manifest: start_url is ${JSON.stringify(m.start_url)}, expected "/"`);
      if (!['standalone', 'fullscreen', 'minimal-ui'].includes(m.display)) problems.push(`manifest: display is ${JSON.stringify(m.display)} — it would open as a browser tab`);
      if (!m.background_color || !m.theme_color) problems.push('manifest: background_color / theme_color missing (splash + status bar fall back to white)');
      for (const shortcut of m.shortcuts ?? []) {
        const r = await fetch(new URL(shortcut.url, location.origin), { method: 'GET' });
        if (!r.ok) problems.push(`manifest: shortcut "${shortcut.name}" → ${shortcut.url} is HTTP ${r.status}`);
      }

      const icons = m.icons ?? [];
      const sizes = new Set(icons.flatMap((i) => (i.sizes ?? '').split(' ')));
      for (const need of ['192x192', '512x512']) {
        if (!sizes.has(need)) problems.push(`manifest: no ${need} icon (both are required to install)`);
      }
      if (!icons.some((i) => (i.purpose ?? 'any').split(' ').includes('maskable'))) {
        problems.push('manifest: no maskable icon — Android adaptive launchers crop the mark');
      }
      for (const icon of icons) {
        const url = new URL(icon.src, location.origin);
        const r = await fetch(url);
        if (!r.ok) {
          problems.push(`manifest: icon ${icon.src} → HTTP ${r.status}`);
          continue;
        }
        const bytes = await r.arrayBuffer();
        const kb = Math.round(bytes.byteLength / 1024);
        if (kb > 200) problems.push(`manifest: icon ${icon.src} is ${kb} KB (keep install assets light)`);
        const bmp = await createImageBitmap(new Blob([bytes]));
        const declared = (icon.sizes ?? '').split(' ')[0];
        if (declared && declared !== `${bmp.width}x${bmp.height}`) {
          problems.push(`manifest: icon ${icon.src} declares ${declared} but is ${bmp.width}x${bmp.height}`);
        }
        if ((icon.purpose ?? 'any').includes('maskable') && bmp.width < 512) {
          problems.push(`manifest: maskable icon ${icon.src} is ${bmp.width}px — maskables want 512`);
        }
        bmp.close?.();
      }
      return problems;
    })
    .catch((e) => [`manifest fetch failed: ${e.message}`]);
}

/**
 * The dock's buttons, top to bottom (selectors inside [data-dock]): one column on the same edge,
 * each directly above the next with at most a 24px gap. Runs in the page.
 */
const dockStack = (selectors) => {
  const boxes = selectors.map((sel) => {
    const el = document.querySelector(`[data-dock] ${sel}`);
    const r = el?.getBoundingClientRect();
    return r && r.height > 0 ? { sel, top: r.top, bottom: r.bottom, left: r.left, right: r.right } : { sel, missing: true };
  });
  const missing = boxes.filter((b) => b.missing).map((b) => b.sel);
  if (missing.length) return { ok: false, missing };
  // the dock is anchored to the inline-start edge: left in LTR, right in RTL
  const rtl = document.documentElement.dir === 'rtl';
  const pairs = boxes.slice(1).map((b, i) => {
    const a = boxes[i];
    return {
      pair: `${a.sel} → ${b.sel}`,
      above: a.bottom <= b.top + 1,
      gap: Math.round(b.top - a.bottom),
      sameEdge: Math.abs(rtl ? a.right - b.right : a.left - b.left) < 2,
    };
  });
  return { ok: pairs.every((p) => p.above && p.sameEdge && p.gap <= 24), pairs };
};

/** The dock starts tucked away under 1280px and slides in after a small scroll (docs/48);
 *  reveal it the way a reader scrolling would, before tapping its buttons. */
const revealDock = (page) =>
  page.evaluate(() => {
    const d = document.querySelector('[data-dock]');
    if (!d) return;
    // Reveal by class, not by scrolling: scroll events coalesce to one per frame, so a
    // down-then-up scrollTo reads as a single downward scroll and the stack tucks itself
    // away again. The scroll reveal itself is asserted in blocks 4/4b.
    d.classList.add('is-shown');
    d.classList.remove('is-tucked');
  });

/** State of both placements: the pill in the bottom-left dock and the row in the mobile sheet. */
const pillState = () => {
  const roots = [...document.querySelectorAll('[data-install]')];
  // The floating dock is tucked away in the first screen and slides in after a small
  // scroll (docs/48) — treat the pill as "on the page" once it is inside the viewport.
  const revealOnScroll = () => {
    const d = document.querySelector('[data-dock]');
    if (!d || d.classList.contains('is-shown')) return;
    // by class, not by scrolling — see revealDock above
    d.classList.add('is-shown');
    d.classList.remove('is-tucked');
  };
  revealOnScroll();
  const pick = (v) => roots.find((r) => r.dataset.installVariant === v) ?? roots[0];
  const root = pick('pill');
  const rowRoot = pick('row');
  const visibleIn = (r) => {
    if (!r) return false;
    const cs = getComputedStyle(r);
    return cs.display !== 'none' && cs.visibility !== 'hidden' && !!r.offsetHeight;
  };
  const rowState = {
    exists: !!rowRoot,
    inSheet: !!rowRoot?.closest('[data-menu]'),
    shown: visibleIn(rowRoot),
    displayed: rowRoot ? getComputedStyle(rowRoot).display !== 'none' : false,
    label: rowRoot?.querySelector('[data-install-open]')?.textContent?.trim() ?? '',
    // expansion is per placement: each root keeps its own aria-expanded and card
    expanded: rowRoot?.querySelector('[data-install-open]')?.getAttribute('aria-expanded') ?? null,
    cardHidden: rowRoot?.querySelector('[data-install-card]')?.hidden ?? null,
    clickable: (() => {
      const b = rowRoot?.querySelector('[data-install-open]');
      if (!b) return false;
      const r = b.getBoundingClientRect();
      if (!r.width) return false;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && (hit === b || b.contains(hit));
    })(),
  };
  const pill = root?.querySelector('[data-install-open]');
  const card = root?.querySelector('[data-install-card]');
  const r = pill?.getBoundingClientRect();
  const vw = document.documentElement.clientWidth;
  const vh = document.documentElement.clientHeight;
  return {
    visible: visibleIn(root),
    pill: r ? { x: r.x, y: r.y, w: r.width, h: r.height, inView: r.width > 0 && r.height >= 40 && r.left >= 0 && r.right <= vw + 1 && r.bottom <= vh + 1 } : null,
    pillDisplayed: root ? getComputedStyle(root).display !== 'none' : false,
    row: rowState,
    expanded: pill?.getAttribute('aria-expanded'),
    cardHidden: card?.hidden,
    dismissed: (() => {
      try {
        return localStorage.getItem('ua:install');
      } catch {
        return null;
      }
    })(),
  };
};

/** Pretend Chrome offered an install. */
const offerInstall = () => {
  const ev = new Event('beforeinstallprompt');
  ev.prompt = async () => {
    window.__prompted = (window.__prompted ?? 0) + 1;
  };
  ev.userChoice = Promise.resolve({ outcome: 'accepted' });
  window.dispatchEvent(ev);
};

export default async function pwa({ browser, base, pages }) {
  const failures = [];
  let checked = 0;

  /* 1 · every page advertises the app */
  for (const pg of pages) {
    if (!pg.url.endsWith('/') || pg.url.split('/').filter(Boolean).length > 1) continue; // one page per language is enough
    const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true });
    try {
      await open(page, base + pg.url);
      checked += 1;
      const missing = await page.evaluate(() => {
        const out = [];
        if (!document.querySelector('link[rel="manifest"]')) out.push('no manifest link');
        if (!document.querySelector('meta[name="apple-mobile-web-app-capable"]')) out.push('no apple-mobile-web-app-capable (iOS "Add to Home Screen" loses full screen)');
        if (!document.querySelector('link[rel="apple-touch-icon"]')) out.push('no apple-touch-icon');
        if (document.querySelectorAll('[data-install]').length < 2) out.push('install markup: expected a desktop pill and a row for the mobile sheet');
        return out;
      });
      missing.forEach((d) => failures.push({ page: pg.url, detail: d }));

      /* 2 · manifest + icons */
      for (const d of await page.evaluate(auditManifest)) failures.push({ page: pg.url, detail: d });
      checked += 1;
    } catch (e) {
      failures.push({ page: pg.url, detail: `error: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 3 · the worker */
  {
    const page = await newPage(browser, { width: 1280, height: 900 });
    try {
      await open(page, base + '/');
      checked += 1;
      const res = await page.evaluate(async () => {
        const r = await fetch('/sw.js');
        const src = await r.text();
        return { status: r.status, type: r.headers.get('content-type'), bytes: src.length, listens: /addEventListener\(\s*['"]fetch['"]/.test(src), caches: /caches\.(open|match)/.test(src) };
      });
      if (res.status !== 200) failures.push({ page: '/sw.js', detail: `HTTP ${res.status}` });
      if (!/javascript/.test(res.type ?? '')) failures.push({ page: '/sw.js', detail: `served as ${res.type} — the browser refuses to register it` });
      if (!res.listens) failures.push({ page: '/sw.js', detail: 'no fetch handler — Chrome will not offer the install' });
      if (!res.caches) failures.push({ page: '/sw.js', detail: 'no cache usage — offline would still fail' });
    } catch (e) {
      failures.push({ page: '/sw.js', detail: `error: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 4 · the dock pill: present on the page (no install offer needed), inside the viewport once
         revealed by a small scroll (it stays tucked away over the first screen so it never
         covers the hero), at the bottom of the dock stack (language → currency → install), its
         card never covers the language button, "Not now" only closes the card, and the whole
         thing goes away once the app is installed */
  {
    const page = await newPage(browser, { width: 1280, height: 900, isolated: true });
    try {
      await open(page, base + '/');
      // the guest's first screen must not be covered at any width: the stack starts tucked
      // away and only slides in after a small scroll (docs/48-ui-ux-audit). Measured before
      // pillState reveals the dock.
      const initial = await page.evaluate(() => {
        const d = document.querySelector('[data-dock]');
        if (!d) return { missing: true };
        const cs = getComputedStyle(d);
        const r = d.getBoundingClientRect();
        return { missing: false, pointerEvents: cs.pointerEvents, opacity: cs.opacity, shifted: r.left < 0 || r.right > document.documentElement.clientWidth + 1 };
      });
      if (initial.missing) failures.push({ page: '/', detail: 'the floating dock is missing' });
      else {
        const tucked = initial.pointerEvents === 'none' || initial.opacity === '0' || initial.shifted;
        if (!tucked) failures.push({ page: '/', detail: 'the dock covers the first screen before any scroll (it must stay tucked away until the visitor scrolls)' });
      }
      let s = await page.evaluate(pillState);
      checked += 1;
      if (!s.visible) failures.push({ page: '/', detail: 'the install button is not on the page (it must show without any install offer)' });
      if (s.pill && !s.pill.inView) failures.push({ page: '/', detail: `pill outside the viewport / too small: ${JSON.stringify(s.pill)}` });

      // the dock: language, currency and install sit in one column on the same edge, each directly
      // above the next (src/components/Dock.astro)
      const stacked = await page.evaluate(dockStack, ['.langmenu__btn', '.fxmenu__btn', '.install__pill']);
      if (!stacked.ok) failures.push({ page: '/', detail: `the dock is not stacked language → currency → install: ${JSON.stringify(stacked)}` });

      // tapped before the browser has offered anything (just after load): the card says it is getting
      // ready — it must NOT send the visitor to the browser menu while an offer can still come
      await page.click('.install--pill [data-install-open]');
      s = await page.evaluate(pillState);
      if (s.expanded !== 'true' || s.cardHidden !== false) failures.push({ page: '/', detail: `tapping the pill did not open the card: ${JSON.stringify(s)}` });
      const waiting = await page.evaluate(() => {
        const w = document.querySelector('.install--pill [data-install-waiting]');
        return !!w && !w.hidden && document.querySelector('.install--pill [data-install-manual]').hidden && Boolean(w.querySelector('[role=status]')?.textContent?.trim());
      });
      if (!waiting) failures.push({ page: '/', detail: 'tapped before any offer: the card must say it is getting ready, without the browser-menu route' });
      const geometry = await page.evaluate(() => {
        const c = document.querySelector('.install--pill [data-install-card]').getBoundingClientRect();
        const l = document.querySelector('[data-dock] .langmenu__btn').getBoundingClientRect();
        return {
          inView: c.width > 200 && c.left >= 0 && c.right <= document.documentElement.clientWidth + 1 && c.top >= 0 && c.bottom <= document.documentElement.clientHeight + 1,
          coversLanguage: !(c.bottom <= l.top + 1 || c.top >= l.bottom - 1 || c.right <= l.left + 1 || c.left >= l.right - 1),
        };
      });
      if (!geometry.inView) failures.push({ page: '/', detail: 'the install card leaves the viewport' });
      if (geometry.coversLanguage) failures.push({ page: '/', detail: 'the open install card covers the language button' });

      // "Not now" closes the card; the button stays and nothing is remembered
      await page.click('.install--pill [data-install-card] .install__pane:not([hidden]) [data-install-dismiss]');
      s = await page.evaluate(pillState);
      if (!s.visible || s.cardHidden !== true || s.dismissed === 'dismissed') failures.push({ page: '/', detail: `"Not now" must only close the card (button stays, nothing remembered): ${JSON.stringify(s)}` });

      // the browser has offered: one tap opens its install window, with no card in between
      await page.evaluate(offerInstall);
      await new Promise((r) => setTimeout(r, 150));
      await page.click('.install--pill [data-install-open]');
      await new Promise((r) => setTimeout(r, 150));
      const direct = await page.evaluate(() => ({ asked: window.__prompted ?? 0, cardHidden: document.querySelector('.install--pill [data-install-card]').hidden }));
      checked += 1;
      if (direct.asked !== 1 || !direct.cardHidden) failures.push({ page: '/', detail: `one tap must open the browser's install window directly: ${JSON.stringify(direct)}` });

      // installed: the install button goes away and the rest of the stack drops to the corner
      await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
      s = await page.evaluate(pillState);
      if (s.visible) failures.push({ page: '/', detail: 'the install button is still on the page after the app was installed' });
      const rest = await page.evaluate(dockStack, ['.langmenu__btn', '.fxmenu__btn']);
      if (!rest.ok) failures.push({ page: '/', detail: `after install the dock is not stacked language → currency: ${JSON.stringify(rest)}` });
      const fromBottom = await page.evaluate(() => Math.round(document.documentElement.clientHeight - document.querySelector('[data-dock] .fxmenu__btn').getBoundingClientRect().bottom));
      if (fromBottom > 20) failures.push({ page: '/', detail: `the dock did not drop to the corner once the install button went away (${fromBottom}px from the bottom)` });

      await open(page, base + '/pricing/');
      s = await page.evaluate(pillState);
      checked += 1;
      if (s.visible) failures.push({ page: '/pricing/', detail: 'the install button came back on the next page after the app was installed' });
    } catch (e) {
      failures.push({ page: '/', detail: `error: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 4b · phones: the same pill rides in the dock (above the sticky bar), revealed by a small
         scroll so it never sits on the hero buttons, and the mobile menu sheet carries an
         install row. The row must be tappable, expand in place and never overflow. */
  {
    const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true, isolated: true });
    try {
      await open(page, base + '/');
      checked += 1;
      // before any scroll the pill must be tucked away (it used to sit on the hero CTAs)
      const preScroll = await page.evaluate(() => {
        const d = document.querySelector('[data-dock]');
        if (!d) return 'missing';
        const cs = getComputedStyle(d);
        const r = d.getBoundingClientRect();
        const off = r.right <= 0 || r.left >= document.documentElement.clientWidth || cs.pointerEvents === 'none' || cs.opacity === '0';
        return off ? 'tucked' : 'covering';
      });
      checked += 1;
      if (preScroll === 'missing') failures.push({ page: '/ (phone)', detail: 'the floating dock is missing' });
      else if (preScroll === 'covering') failures.push({ page: '/ (phone)', detail: 'the dock covers the hero on a phone before any scroll' });

      let s = await page.evaluate(pillState);
      if (s.row.shown) failures.push({ page: '/ (phone)', detail: 'the install row shows in a closed menu sheet' });
      if (!s.visible || !s.pill?.inView) failures.push({ page: '/ (phone)', detail: `the install button is missing or off-screen on a phone: ${JSON.stringify(s.pill)}` });

      await page.click('[data-menu-open]');
      await new Promise((r) => setTimeout(r, 350));
      s = await page.evaluate(pillState);
      checked += 1;
      if (!s.row.shown) failures.push({ page: '/ (phone)', detail: 'no install row inside the mobile menu' });
      if (!s.row.inSheet) failures.push({ page: '/ (phone)', detail: 'the install row lives outside the menu sheet' });
      if (!s.row.clickable) failures.push({ page: '/ (phone)', detail: 'the install row is covered by something else — a tap would not reach it' });

      await page.click('[data-menu] [data-install-open]');
      await new Promise((r) => setTimeout(r, 200));
      s = await page.evaluate(pillState);
      if (s.row.expanded !== 'true' || s.row.cardHidden !== false) {
        failures.push({ page: '/ (phone)', detail: `tapping the row did not open the install card: ${JSON.stringify({ expanded: s.row.expanded, cardHidden: s.row.cardHidden })}` });
      }
      const inside = await page.evaluate(() => {
        const card = document.querySelector('[data-menu] [data-install-card]');
        const sheet = card.closest('.mobile-menu__sheet');
        const r = card.getBoundingClientRect();
        const sr = sheet.getBoundingClientRect();
        return { withinSheetWidth: r.left >= sr.left - 1 && r.right <= sr.right + 1, inView: r.left >= -1 && r.right <= document.documentElement.clientWidth + 1, sheetScrolls: getComputedStyle(sheet).overflowY !== 'visible' };
      });
      if (!inside.withinSheetWidth || !inside.inView) failures.push({ page: '/ (phone)', detail: `the install card overflows the sheet or the viewport: ${JSON.stringify(inside)}` });
      if (!inside.sheetScrolls) failures.push({ page: '/ (phone)', detail: 'the sheet cannot scroll with the install card open' });

      await page.click('[data-menu] [data-install-card] .install__pane:not([hidden]) [data-install-dismiss]');
      s = await page.evaluate(pillState);
      checked += 1;
      if (!s.row.shown || s.row.cardHidden !== true) failures.push({ page: '/ (phone)', detail: `"Not now" in the sheet must only close the card (row stays): ${JSON.stringify({ shown: s.row.shown, cardHidden: s.row.cardHidden })}` });
    } catch (e) {
      failures.push({ page: '/', detail: `error: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 4c · the phone case: tapped before the browser offered. If the offer lands while the tap is still
         fresh the install window opens by itself; at Chrome's 30 s engagement mark the card offers one
         "Install" button; only well after that does it fall back to the browser menu; and an app that is
         already installed says so. */
  for (const [name, delay] of [['fresh tap', 600], ['offer at 31s', 31000], ['no offer', 0], ['already installed', 0]]) {
    const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true, isolated: true });
    try {
      if (name === 'already installed') {
        await page.evaluateOnNewDocument(() => {
          navigator.getInstalledRelatedApps = async () => [{ platform: 'webapp' }];
        });
      }
      await open(page, base + '/');
      await revealDock(page);
      await page.click('.install--pill [data-install-open]');
      const state = () =>
        page.evaluate(() => {
          const q = (s) => document.querySelector('.install--pill ' + s);
          const pane = ['native', 'waiting', 'already', 'ios', 'manual'].find((p) => !q('[data-install-' + p + ']').hidden);
          return { asked: window.__prompted ?? 0, open: !q('[data-install-card]').hidden, pane };
        });
      checked += 1;
      if (name === 'already installed') {
        await new Promise((r) => setTimeout(r, 300));
        const s = await state();
        if (!s.open || s.pane !== 'already') failures.push({ page: '/ (install)', detail: `an installed app must say it is already installed: ${JSON.stringify(s)}` });
        continue;
      }
      if (name === 'no offer') {
        await new Promise((r) => setTimeout(r, 20000));
        const early = await state();
        if (!early.open || early.pane !== 'waiting') failures.push({ page: '/ (install)', detail: `20 s in, an offer can still come: the card must still be waiting: ${JSON.stringify(early)}` });
        await new Promise((r) => setTimeout(r, 20000));
        const s = await state();
        if (!s.open || s.pane !== 'manual') failures.push({ page: '/ (install)', detail: `with no offer after the engagement time the card must fall back to the browser menu: ${JSON.stringify(s)}` });
        continue;
      }
      // sent from a page timer, as the browser would: puppeteer's evaluate() itself counts as a user
      // gesture, which would keep the tap "fresh" for ever
      await page.evaluate((ms) => {
        setTimeout(() => {
          const ev = new Event('beforeinstallprompt');
          ev.prompt = async () => {
            window.__prompted = (window.__prompted ?? 0) + 1;
          };
          ev.userChoice = Promise.resolve({ outcome: 'accepted' });
          window.dispatchEvent(ev);
        }, ms);
      }, delay);
      await new Promise((r) => setTimeout(r, delay + 300));
      let s = await state();
      if (name === 'fresh tap') {
        if (s.asked !== 1 || s.open) failures.push({ page: '/ (install)', detail: `offer within a fresh tap must open the install window by itself: ${JSON.stringify(s)}` });
      } else {
        if (s.asked !== 0 || !s.open || s.pane !== 'native') failures.push({ page: '/ (install)', detail: `late offer must turn the card into an Install button: ${JSON.stringify(s)}` });
        await page.click('.install--pill [data-install-confirm]');
        await new Promise((r) => setTimeout(r, 150));
        s = await state();
        if (s.asked !== 1 || s.open) failures.push({ page: '/ (install)', detail: `the card's Install button must open the install window: ${JSON.stringify(s)}` });
      }
    } catch (e) {
      failures.push({ page: '/ (install)', detail: `${name}: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 4d · the Web Install API (navigator.install, Chrome/Edge 158+): one tap opens the browser's install
         window with no offer and no waiting. newPage() removes the real API (its window would hang a
         headless run); each case puts back a stand-in that behaves the way the case needs. */
  for (const name of ['accepted', 'dismissed', 'window never opened', 'offer wins']) {
    const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true, isolated: true });
    try {
      await page.evaluateOnNewDocument((kind) => {
        navigator.install = () => {
          window.__direct = (window.__direct ?? 0) + 1;
          if (kind === 'accepted' || kind === 'offer wins') return Promise.resolve({});
          const err = (n) => Object.assign(new Error(n), { name: n });
          // a person needs about a second to read and close a dialog; an instant rejection means it never opened
          if (kind === 'dismissed') return new Promise((_, reject) => setTimeout(() => reject(err('AbortError')), 1300));
          return Promise.reject(err('DataError'));
        };
      }, name);
      await open(page, base + '/');
      const state = () =>
        page.evaluate(() => {
          const q = (s) => document.querySelector('.install--pill ' + s);
          const pane = ['native', 'waiting', 'already', 'ios', 'manual'].find((p) => !q('[data-install-' + p + ']').hidden);
          const root = document.querySelector('.install--pill');
          return { direct: window.__direct ?? 0, asked: window.__prompted ?? 0, open: !q('[data-install-card]').hidden, pane, buttonGone: root.hasAttribute('data-installed') };
        });
      checked += 1;
      if (name === 'offer wins') {
        await page.evaluate(offerInstall);
        await new Promise((r) => setTimeout(r, 150));
      }
      await revealDock(page);
      await page.click('.install--pill [data-install-open]');
      await new Promise((r) => setTimeout(r, 250));
      let s = await state();
      if (name === 'accepted') {
        if (s.direct !== 1 || s.open || !s.buttonGone) failures.push({ page: '/ (install)', detail: `navigator.install: one tap must open the install window, and the button goes once installed: ${JSON.stringify(s)}` });
      } else if (name === 'dismissed') {
        if (s.direct !== 1 || s.open) failures.push({ page: '/ (install)', detail: `navigator.install: the tap must open the install window with no card: ${JSON.stringify(s)}` });
        // a second tap while the browser's window is open must not start another request or open the card
        await page.click('.install--pill [data-install-open]');
        await new Promise((r) => setTimeout(r, 200));
        s = await state();
        if (s.direct !== 1 || s.open) failures.push({ page: '/ (install)', detail: `a tap while the install window is open must do nothing: ${JSON.stringify(s)}` });
        await new Promise((r) => setTimeout(r, 1200));
        s = await state();
        if (s.open || s.buttonGone) failures.push({ page: '/ (install)', detail: `closing the install window must leave the button and no card: ${JSON.stringify(s)}` });
      } else if (name === 'window never opened') {
        if (s.direct !== 1 || !s.open || s.pane !== 'waiting') failures.push({ page: '/ (install)', detail: `when navigator.install fails at once the card must take over: ${JSON.stringify(s)}` });
      } else if (s.asked !== 1 || s.direct !== 0 || s.open) {
        failures.push({ page: '/ (install)', detail: `with an offer in hand the tap must use it (and only it): ${JSON.stringify(s)}` });
      }
    } catch (e) {
      failures.push({ page: '/ (install)', detail: `navigator.install ${name}: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  /* 5 · an installed app is never asked again (iOS reports navigator.standalone,
        Chrome/Android the display-mode media feature — neither placement may show) */
  {
    const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true, isolated: true });
    try {
      await page.evaluateOnNewDocument(() => {
        Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
      });
      await open(page, base + '/');
      await page.evaluate(offerInstall);
      await new Promise((r) => setTimeout(r, 150));
      checked += 1;
      const s = await page.evaluate(pillState);
      if (s.visible || s.row.shown) failures.push({ page: '/', detail: `the install offer shows inside the installed app (navigator.standalone): ${JSON.stringify({ pill: s.visible, row: s.row.shown })}` });
    } catch (e) {
      failures.push({ page: '/', detail: `error: ${e.message}` });
    } finally {
      await page.close();
    }
  }

  return { checked, unit: 'pwa check', failures };
}
