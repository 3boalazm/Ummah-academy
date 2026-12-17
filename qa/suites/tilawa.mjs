/**
 * tilawa — the recitation companion's own behaviour, on a phone, with a stand-in engine
 * (qa/lib/tilawa-mock.js, served in place of the real chunk: no model download, no network).
 * What the engine recognises is the open-source project's business; this checks what the page does
 * with its events: following, hints, notes, stop / again / retry / cancel, passage picking, and the
 * phone realities (long ayahs, screen lock, silence, a lost microphone, leaving the page).
 */
import { readFileSync } from 'node:fs';
import { newPage, open } from '../lib/browser.mjs';

const MOCK = readFileSync(new URL('../lib/tilawa-mock.js', import.meta.url), 'utf8');
/** The tap exactly as the installed engine ships it, and our file copy of it. */
const ENGINE_TAP = readFileSync(new URL('../../node_modules/@tilawa/core/dist/web.js', import.meta.url), 'utf8').match(/const WORKLET = `([\s\S]*?)`;/)?.[1] ?? '';
const OUR_TAP = readFileSync(new URL('../../src/scripts/tilawa/tap.worklet.js', import.meta.url), 'utf8');
const code = (s) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\s+/g, ' ').trim();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function openTilawa(browser, base, path = '/tilawa/') {
  const page = await newPage(browser, { width: 390, height: 844, mobile: true, touch: true, isolated: true });
  await page.setBypassServiceWorker(true); // the worker would fetch the engine chunk past the interception
  await page.setRequestInterception(true);
  page.on('request', (r) => {
    if (/\/_astro\/web\.[\w-]+\.js$/.test(new URL(r.url()).pathname)) return r.respond({ status: 200, contentType: 'text/javascript', body: MOCK });
    if (/tilawa\.dev/.test(r.url())) return r.abort();
    r.continue();
  });
  await page.evaluateOnNewDocument((tap) => {
    window.__tapSource = tap;
    window.__tw = { calls: [] };
    window.__locks = { asked: 0, released: 0 };
    window.__buzz = 0;
    navigator.vibrate = () => ((window.__buzz += 1), true);
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => ((window.__locks.asked += 1), { release: async () => (window.__locks.released += 1) }) } });
    // a real (silent) audio track, so "the microphone was lost" can be played out
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = new AudioContext().createMediaStreamDestination().stream;
      window.__track = stream.getAudioTracks()[0];
      return stream;
    };
  }, ENGINE_TAP);
  await open(page, base + path);
  return page;
}

const click = (page, name) => page.evaluate((n) => document.querySelector(`[data-tw="${n}"]`).click(), name);
const until = (page, view) => page.waitForFunction((v) => document.querySelector('[data-tilawa]').dataset.view === v, { timeout: 8000 }, view);
const emit = (page, e) => page.evaluate((ev) => window.__tw.session.emit(ev), e);
const pos = (page, surah, ayah, word, state = 'locked', extra = {}) => emit(page, { type: 'position', state, observed: state === 'lost' ? [] : [{ word: { surah, ayah, word } }], ...extra });
/** the engine switching from one copy of a shared wording to the other */
const settled = (from, to) => ({ relocated: { from: { surah: from[0], ayah: from[1], word: from[2] }, to: { surah: to[0], ayah: to[1], word: to[2] } } });
/** several words in a row, each as "surah:ayah:word" */
const words = async (page, ...list) => {
  for (const w of list) await pos(page, ...w.split(':').map(Number));
};
const place = (page) => page.evaluate(() => ({
  ayah: document.querySelector('[data-tw="ayah"]').dataset.ref,
  warning: document.querySelector('[data-tw="left"]').hidden ? '' : document.querySelector('[data-tw="left-text"]').textContent,
  notes: [...document.querySelectorAll('[data-tw="notes"] .tw-note')].map((n) => n.dataset.class),
  buzz: window.__buzz,
}));
const note = (page, id, errorClass, surah, ayah, word, state = 'confirmed') => emit(page, { type: 'checker', id, state, errorClass, location: { surah, ayah, word }, confidence: 0.9 });
const text = (page, name) => page.$eval(`[data-tw="${name}"]`, (e) => (e.hidden ? '' : e.textContent.trim()));
const listen = async (page) => {
  await click(page, 'btn-start');
  await until(page, 'listening');
};
const passage = async (page, surah) => {
  await page.evaluate(() => (document.querySelector('[data-tw="passage"]').open = true));
  await page.waitForSelector('[data-tw="passage-surah"][data-ready]');
  await page.select('[data-tw="passage-surah"]', surah);
  await page.evaluate(() => document.querySelector('[data-tw="passage-form"]').requestSubmit());
};

export default async function tilawa({ browser, base }) {
  const failures = [];
  let checked = 0;
  async function scenario(name, run, path = '/tilawa/') {
    let page;
    try {
      page = await openTilawa(browser, base, path);
      const expect = (ok, detail) => {
        checked += 1;
        if (!ok) failures.push({ page: `${path} (${name})`, detail });
      };
      await run(page, expect);
    } catch (e) {
      failures.push({ page: `${path} (${name})`, detail: `error: ${e.message}` });
    } finally {
      await page?.close();
    }
  }

  checked += 1;
  if (!ENGINE_TAP || code(ENGINE_TAP) !== code(OUR_TAP)) failures.push({ page: 'src/scripts/tilawa/tap.worklet.js', detail: 'the engine\'s microphone tap changed: copy the new WORKLET from @tilawa/core/dist/web.js' });

  await scenario('microphone under the site policy', async (page, expect) => {
    const refused = [];
    page.on('console', (m) => /Content Security Policy|worklet/i.test(m.text()) && refused.push(m.text().slice(0, 160)));
    await click(page, 'btn-start');
    await page.waitForFunction(() => ['listening', 'mic-error'].includes(document.querySelector('[data-tilawa]').dataset.view), { timeout: 8000 });
    const state = await page.evaluate(() => ({ view: document.querySelector('[data-tilawa]').dataset.view, why: document.querySelector('[data-tw="mic-error-code"]').textContent }));
    expect(state.view === 'listening', `the microphone does not start under the production Content-Security-Policy: ${state.why} ${refused[0] ?? ''}`);
    const bars = await page.evaluate(() => {
      // the dock is tucked away in the first screen (docs/48): display:none or a parked,
      // non-interactive stack does not count as a bar over the page.
      const overlaps = (e) => {
        if (getComputedStyle(e).display === 'none') return false;
        if (e.classList.contains('dock')) {
          const cs = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          if (cs.pointerEvents === 'none' || cs.opacity === '0' || r.right <= 0 || r.left >= document.documentElement.clientWidth) return false;
        }
        return true;
      };
      return ['.dock', '.sticky-cta'].filter((sel) => [...document.querySelectorAll(sel)].some(overlaps));
    });
    expect(bars.length === 0, `floating bars cover the take: ${bars}`);
  });

  for (const [mode, title] of [['busy', /microphone is busy/i], ['broken', /couldn.t start the microphone/i]]) {
    await scenario(`mic error: ${mode}`, async (page, expect) => {
      await page.evaluate((m) => (window.__tw.listenMode = m), mode);
      await click(page, 'btn-start');
      await until(page, 'mic-error');
      const got = `${await text(page, 'mic-error-title')} | ${await text(page, 'mic-error-code')}`;
      expect(title.test(got) && (mode !== 'broken' || /InvalidStateError/.test(got)), `a failure that is not "no microphone" is described wrongly: ${got}`);
    });
  }

  await scenario('following', async (page, expect) => {
    await listen(page);
    expect(await page.evaluate(() => typeof window.__tw.opts.onError === 'function'), 'listen() gets no onError: an engine failure would leave the page "listening" for ever');
    expect((await page.evaluate(() => window.__locks.asked)) === 1, 'the screen is not kept awake while listening');
    await pos(page, 36, 1, 1);
    await pos(page, 36, 2, 2, 'lost');
    expect((await text(page, 'hint')).length > 0, '"lost your place" is never shown after the place was locked');
    await pos(page, 2, 282, 100);
    for (let i = 0; i < 6; i++) await note(page, `n${i}`, i % 2 ? 'omitted_word' : 'wrong_word', 2, 282, 5 + i * 9);
    await pos(page, 2, 282, 120);
    await wait(250);
    const box = await page.evaluate(() => {
      const at = (el) => el.getBoundingClientRect();
      const ayah = at(document.querySelector('[data-tw="ayah"]'));
      const word = at(document.querySelector('[data-tw="ayah"] .tw-word.is-current'));
      const stop = at(document.querySelector('[data-tw="btn-stop"]'));
      return { vh: innerHeight, wordInBox: word.top >= ayah.top - 2 && word.bottom <= ayah.bottom + 2, wordOnScreen: word.top >= 0 && word.bottom <= innerHeight, stopOnScreen: stop.top >= 0 && stop.bottom <= innerHeight };
    });
    expect(box.wordInBox && box.wordOnScreen, `a long ayah loses the current word off screen: ${JSON.stringify(box)}`);
    expect(box.stopOnScreen, `Stop is pushed off a phone screen by a long ayah and notes: ${JSON.stringify(box)}`);
  
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    expect((await page.evaluate(() => window.__locks.released)) === 1, 'the wake lock is not released after stopping');
    const order = await page.evaluate(() => {
      const y = (s) => document.querySelector(s).getBoundingClientRect();
      return { summary: y('[data-tw="summary"]').top, ayah: y('[data-tw="ayah"]').top, againBottom: y('[data-tw="btn-again"]').bottom, vh: innerHeight };
    });
    expect(order.summary < order.ayah && order.summary >= 0 && order.againBottom <= order.vh, `after stopping, the verdict and "again" are not the first thing on screen: ${JSON.stringify(order)}`);
  });

  await scenario('silence', async (page, expect) => {
    await listen(page);
    await wait(9500);
    expect((await text(page, 'quiet')).length > 0, 'a silent microphone is never mentioned');
    await page.evaluate(() => window.__tw.opts.onLevel(-30));
    expect((await text(page, 'quiet')) === '', 'the silence warning stays after sound returns');
    // after sound has been heard, a pause in an ordinary room is the reciter remembering, not a fault
    const feed = (db, ms) => page.evaluate((v, d) => new Promise((done) => { const t = setInterval(() => window.__tw.opts.onLevel(v), 100); setTimeout(() => (clearInterval(t), done()), d); }), db, ms);
    await feed(-72, 9500);
    expect((await text(page, 'quiet')) === '', 'a pause to remember the next ayah is reported as "I can’t hear you"');
    await feed(-120, 9500);
    expect((await text(page, 'quiet')).length > 0, 'a dead input (muted mid-recitation) is never mentioned');
  });

  await scenario('passage end, repeats and skips', async (page, expect) => {
    await passage(page, '112');
    await until(page, 'listening');
    await pos(page, 112, 1, 1);
    await pos(page, 112, 2, 1);
    await pos(page, 112, 3, 1);
    await pos(page, 112, 2, 1); // goes back and repeats
    await pos(page, 112, 3, 1);
    await note(page, 's', 'skipped_passage', 112, 3, 2);
    await pos(page, 112, 4, 2);
    expect((await text(page, 'hint')) === '', 'the end-of-passage message shows before the end');
    await pos(page, 112, 4, 5);
    expect(/end of the passage/.test(await text(page, 'hint')), 'reaching the last word of the passage is not acknowledged');
    const card = await page.$eval('[data-tw="notes"] .tw-note__word', (e) => e.textContent);
    expect(card.endsWith('…'), `a skipped part reads as one wrong word: "${card}"`);
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    const s = await text(page, 'summary');
    expect(/112:1–4/.test(s) && !/ and /.test(s), `repeating an ayah splits the summary: "${s}"`);
  });

  await scenario('leaving a surah', async (page, expect) => {
    await listen(page);
    await words(page, '36:1:1', '36:2:1', '36:2:2');
    await words(page, '37:1:1', '37:1:2');
    let at = await place(page);
    expect(at.ayah === '36:2' && !at.warning, `two words of another surah must neither move the screen nor accuse: ${JSON.stringify(at)}`);
    await words(page, '37:2:1');
    at = await place(page);
    expect(at.ayah === '36:2' && /Yaseen.*36:2.*Saaffaat/.test(at.warning) && at.notes.join() === 'left_surah' && at.buzz === 1, `going on into another surah mid-way must be said, noted and held: ${JSON.stringify(at)}`);
    await words(page, '37:2:2');
    await pos(page, 37, 3, 1, 'lost');
    expect((await place(page)).ayah === '36:2' && (await text(page, 'hint')) === '', 'the held place moves, or a second message crowds the warning');
    await words(page, '36:3:1');
    at = await place(page);
    expect(at.ayah === '36:3' && !at.warning && at.notes.length === 1, `coming back must release the screen and keep the note: ${JSON.stringify(at)}`);
    await words(page, '37:1:1', '37:1:2', '37:2:1');
    await click(page, 'btn-follow');
    at = await place(page);
    expect(at.ayah === '37:2' && !at.warning && at.notes.length === 1, `"carry on in the new surah" must follow and take that note back: ${JSON.stringify(at)}`);
    await words(page, '37:2:2');
    expect((await place(page)).ayah === '37:2', 'the chosen surah is not followed afterwards');
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    const s = await text(page, 'summary');
    expect(/before the end: 1\./.test(s) && !/Nothing to look at/.test(s), `the verdict ignores that the surah was left: "${s}"`);
    await page.evaluate(() => document.querySelector('[data-tw="notes"] .tw-note').click());
    const shown = await page.evaluate(() => ({ ayah: document.querySelector('[data-tw="ayah"]').dataset.ref, said: document.querySelectorAll('[data-tw="ayah"] .tw-word.is-said').length }));
    expect(shown.ayah === '36:2' && shown.said === 2, `the note does not show the place that was left: ${JSON.stringify(shown)}`);
  });

  await scenario('warning on a long ayah', async (page, expect) => {
    await listen(page);
    await words(page, '2:282:40', '2:282:41', '2:282:42', '3:2:1', '3:2:2', '3:2:3');
    await wait(250);
    const box = await page.evaluate(() => {
      const at = (n) => document.querySelector(`[data-tw="${n}"]`).getBoundingClientRect().toJSON();
      return { vh: innerHeight, warning: at('left'), follow: at('btn-follow'), stop: at('btn-stop') };
    });
    expect(box.warning.top >= 0 && box.follow.bottom <= box.vh && box.stop.bottom <= box.vh && box.follow.height >= 40, `the warning, its button and Stop must fit on a phone screen: ${JSON.stringify(box)}`);
  });

  await scenario('finishing a surah', async (page, expect) => {
    await listen(page);
    await words(page, '112:1:1', '112:1:2', '112:1:3', '112:4:2', '112:4:4', '113:1:1');
    const at = await place(page);
    expect(at.ayah === '113:1' && !at.warning && !at.notes.length, `going on after the end of a surah is not leaving it: ${JSON.stringify(at)}`);
  });

  await scenario('look-alike verses', async (page, expect) => {
    await listen(page);
    // the first match was the wrong copy: nothing had been recited "in" it yet
    await words(page, '7:1:1', '2:1:1');
    expect((await place(page)).ayah === '2:1', 'a corrected first match is held as if it were a surah that was left');
    // three words, all inside a wording two places share, then the engine settles on the other one
    await words(page, '37:1:1');
    await words(page, '2:10:3', '2:10:4', '2:10:5');
    await pos(page, 3, 10, 6, 'locked', settled([2, 10, 3], [3, 10, 3]));
    let at = await place(page);
    expect(at.ayah === '3:10' && !at.warning, `the engine settling which copy it hears is not the reciter leaving: ${JSON.stringify(at)}`);
    // words of its own before the shared wording, then the other surah's continuation: that is the slip
    await words(page, '3:11:1', '3:11:2', '3:12:1');
    await pos(page, 8, 52, 4, 'locked', settled([3, 12, 1], [8, 52, 1]));
    await words(page, '8:52:5', '8:52:6');
    at = await place(page);
    expect(at.ayah === '3:12' && at.warning && at.notes.length === 1, `slipping into a look-alike verse of another surah is not reported: ${JSON.stringify(at)}`);
    await pos(page, 3, 12, 3, 'locked', settled([8, 52, 1], [3, 12, 1]));
    at = await place(page);
    expect(at.ayah === '3:12' && !at.warning && !at.notes.length, `a note the engine itself takes back stays: ${JSON.stringify(at)}`);
  });

  await scenario('leaving a declared passage', async (page, expect) => {
    await passage(page, '36');
    await until(page, 'listening');
    await words(page, '36:1:1', '37:1:1', '37:1:2', '37:2:1');
    let at = await place(page);
    expect(at.ayah === '36:1' && at.warning, `leaving the declared surah is not reported: ${JSON.stringify(at)}`);
    await words(page, '36:7:1', '36:7:2');
    await pos(page, 36, 7, 7);
    await words(page, '37:1:1');
    at = await place(page);
    expect(at.ayah === '37:1' && !at.warning, `going on after the declared passage is finished is held: ${JSON.stringify(at)}`);
  });

  await scenario('self-correction', async (page, expect) => {
    await listen(page);
    await pos(page, 112, 1, 1);
    await note(page, 'a', 'wrong_word', 112, 1, 2);
    await note(page, 'a', 'wrong_word', 112, 1, 2, 'resolved');
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    const s = await text(page, 'summary');
    expect(/Nothing to look at again/.test(s), `the summary counts a note that was taken back: "${s}"`);
  });

  await scenario('nothing found', async (page, expect) => {
    await listen(page);
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    expect(await page.$eval('[data-tw="recitation"]', (e) => e.hidden), 'an empty "Listening" panel is left on screen when nothing was found');
  });

  await scenario('passage', async (page, expect) => {
    await passage(page, '112');
    await until(page, 'listening');
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    await click(page, 'btn-again');
    await until(page, 'listening');
    await click(page, 'btn-stop');
    await until(page, 'stopped');
    await click(page, 'btn-free');
    await until(page, 'listening');
    const modes = await page.evaluate(() => window.__tw.calls.map((c) => c.mode).join(' '));
    expect(modes === 'memorization memorization free', `"again" must repeat the passage and "recite freely" must not: ${modes}`);
  });

  await scenario('retry keeps the passage', async (page, expect) => {
    await page.evaluate(() => (window.__tw.listenMode = 'denied'));
    await passage(page, '112');
    await until(page, 'mic-error');
    await page.evaluate(() => (window.__tw.listenMode = 'ok'));
    await click(page, 'btn-retry-mic');
    await until(page, 'listening');
    const modes = await page.evaluate(() => window.__tw.calls.map((c) => c.mode).join(' '));
    expect(modes === 'memorization memorization', `retry after a blocked microphone forgets the passage: ${modes}`);
  });

  await scenario('cancel at the permission prompt', async (page, expect) => {
    await page.evaluate(() => (window.__tw.listenMode = 'hang'));
    await click(page, 'btn-start');
    await until(page, 'mic-pending');
    await click(page, 'btn-cancel-mic');
    await until(page, 'idle');
    await page.evaluate(() => (window.__tw.listenMode = 'ok'));
    await listen(page);
    expect(true, '');
  });

  await scenario('"to" before "from"', async (page, expect) => {
    await page.evaluate(() => (document.querySelector('[data-tw="passage"]').open = true));
    await page.waitForSelector('[data-tw="passage-surah"][data-ready]');
    await page.select('[data-tw="passage-surah"]', '2');
    const r = await page.evaluate(() => {
      const el = (n) => document.querySelector(`[data-tw="${n}"]`);
      el('passage-from').value = '20';
      el('passage-from').dispatchEvent(new Event('change', { bubbles: true }));
      const followed = Number(el('passage-to').value);
      el('passage-to').value = '5';
      return { followed, valid: el('passage-form').checkValidity(), why: el('passage-to').validationMessage };
    });
    expect(r.followed >= 20, `"to" does not follow a later "from": ${r.followed}`);
    expect(!r.valid && r.why.length > 0, `"to" before "from" is silently ignored instead of explained: ${JSON.stringify(r)}`);
  });

  for (const [name, trigger, needle] of [
    ['engine failure', (page) => page.evaluate(() => window.__tw.opts.onError(new Error('inference failed'))), /stopped listening unexpectedly/],
    ['microphone lost', (page) => page.evaluate(() => window.__track.dispatchEvent(new Event('ended'))), /microphone stopped/],
    ['page left', (page) => page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))), /./],
  ]) {
    await scenario(name, async (page, expect) => {
      await listen(page);
      await pos(page, 112, 1, 1);
      await trigger(page);
      await until(page, 'stopped');
      const s = await text(page, 'summary');
      expect(needle.test(s) && (await page.evaluate(() => window.__tw.stops)) === 1, `the take must end and say why: "${s}"`);
    });
  }

  await scenario(
    'arabic counts',
    async (page, expect) => {
      let first = true;
      for (const [n, word] of [[2, 'كلمتان'], [3, '٣ كلمات'], [11, '١١ كلمة ']]) {
        await click(page, first ? 'btn-start' : 'btn-again');
        first = false;
        await until(page, 'listening');
        await pos(page, 2, 282, 1);
        for (let i = 0; i < n; i++) await note(page, `a${n}-${i}`, 'wrong_word', 2, 282, 1 + i * 3);
        await click(page, 'btn-stop');
        await until(page, 'stopped');
        const s = await text(page, 'summary');
        expect(s.includes(word), `${n} words must read "${word}": "${s}"`);
      }
    },
    '/ar/tilawa/',
  );

  return { checked, unit: 'tilawa check', failures };
}
