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
const pos = (page, surah, ayah, word, state = 'locked') => emit(page, { type: 'position', state, observed: state === 'lost' ? [] : [{ word: { surah, ayah, word } }] });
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
    const bars = await page.evaluate(() => ['.dock', '.sticky-cta'].filter((s) => [...document.querySelectorAll(s)].some((e) => getComputedStyle(e).display !== 'none')));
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
