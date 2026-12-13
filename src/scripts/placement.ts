/**
 * Placement test engine (v2) — no contact gate.
 * Instant result → recommendation → prefilled booking, an optional "message me" card (name + WhatsApp,
 * sent as a normal trial request so the team can offer a plan) or an optional WhatsApp share.
 * The percentage and level come from the knowledge questions only; the learner's own
 * ratings ("self" questions) steer the recommendation but are never scored (placement-score.ts).
 * It is a preliminary reading: the result screen says the teacher confirms the level in the free session.
 */
import { track } from './analytics';
import { getAttribution } from './attribution';
import { makeReference } from './booking';
import { receivers, sendRequest } from './requests';
import { COUNTRIES } from '@/data/countries';
import { checkPhone } from '@/data/phone';
import type { TrackTest, TrackKey, Question } from '@/data/placement';
import { scoreTest } from '@/data/placement-score';

interface Rec {
  course: string;
  trial: string;
  href: string;
  why: string;
}
type Level = 'Beginner' | 'Intermediate' | 'Advanced';
type CW = { course: string; why: string };
/** Script strings, serialised by the view from src/locales/<lang>/placement.ts (S) — {placeholders} filled here. */
export interface PlacementStrings {
  lang: string;
  prefix: string;
  levels: Record<Level, string>;
  headlines: Record<Level, string>;
  score: string;
  levelLine: string;
  noStrength: string;
  noFocus: string;
  msg: string[];
  count: string;
  recs: {
    quranRead: CW;
    quranRecite: CW;
    quranTajweed: CW;
    quranHifz: CW;
    arabicNoor: CW;
    arabicTalk: CW;
    arabicGrammar: CW;
    kids: CW[];
    subjects: string[];
    islamic: CW;
  };
}

const toAr = (v: number | string) => String(v).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]);
/** Fill {placeholders}; numbers use Arabic-Indic digits on Arabic pages. */
const fmt = (S: PlacementStrings, tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (_, k: string) => (typeof vars[k] === 'number' && S.lang === 'ar' ? toAr(vars[k]) : String(vars[k] ?? '')));

export function recommend(key: TrackKey, pct: number, a: Record<string, number>, S: PlacementStrings): Rec {
  const R = S.recs;
  const at = (path: string) => `${S.prefix}${path}`;
  const rec = (cw: CW, trial: string, path: string): Rec => ({ ...cw, trial, href: at(path) });
  if (key === 'quran') {
    if (a.q1 === 0) return rec(R.quranRead, 'Noor Al-Bayan', '/online-arabic-classes/');
    if (pct < 0.45) return rec(R.quranRecite, 'Quran Recitation', '/quran-recitation-course/');
    if (pct < 0.8) return rec(R.quranTajweed, 'Tajweed Rules', '/quran-recitation-course/');
    return rec(R.quranHifz, a.q8 >= 2 ? 'Ijazah Program' : 'Quran Memorization (Hifz)', '/quran-memorization-hifz/');
  }
  if (key === 'arabic') {
    if (a.a1 === 0 || pct < 0.4) return rec(R.arabicNoor, 'Noor Al-Bayan', '/online-arabic-classes/');
    if (a.a8 === 2) return rec(R.arabicTalk, 'Arabic Conversation', '/online-arabic-classes/');
    return rec(R.arabicGrammar, 'Arabic Grammar', '/online-arabic-classes/');
  }
  if (key === 'kids') return rec(R.kids[a.k1 ?? 0] ?? R.kids[0], 'Ummah Cubs (Kids)', '/ummah-cubs-kids-islamic-studies/');
  const s = R.subjects[a.i8 ?? 0] ?? R.subjects[0];
  return rec({ course: fmt(S, R.islamic.course, { s }), why: fmt(S, R.islamic.why, { s }) }, 'Islamic Studies', '/online-islamic-studies-classes/');
}

const isArabicText = (s: string) => /[\u0600-\u06FF]/.test(s) && !/[a-z]/i.test(s);

/**
 * Level tests are half of what the portal's Website Requests board promises.
 * Fire-and-forget to the academy (e-mail and/or portal); the result screen never waits on this.
 */
function reportLevelTest(
  root: HTMLElement,
  t: { key: string; label: string },
  level: string,
  percent: number,
  rec: Rec,
): void {
  const urls = receivers(root);
  if (!urls.length) return;
  void sendRequest(urls, {
    kind: 'level-test',
    submissionId: `pt-${Date.now()}-${t.key}`,
    course: rec.trial,
    level,
    lang: root.dataset.lang || 'en',
    source: location.pathname,
    message: rec.course,
    payload: {
      track: t.key,
      trackLabel: t.label,
      percent,
      level,
      recommended: rec.course,
    },
    submitted_at: new Date().toISOString(),
  });
}

/** The dial code of the visitor's own timezone ("+44"), or "" when it is not one we know: then they must type a + number. */
function guessDial(): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  return COUNTRIES.find((c) => c.tz.includes(tz))?.dial ?? '';
}

/**
 * The visitor asked to be messaged about their result: a real lead, sent like a trial request so it lands
 * in the same inbox, with the test result in the note. Resolves true only if a receiver accepted it.
 */
async function sendContact(
  root: HTMLElement,
  t: { key: string },
  level: string,
  percent: number,
  rec: Rec,
  who: { firstName: string; e164: string; whatsapp: string; prefLang: string },
): Promise<boolean> {
  const urls = receivers(root);
  if (!urls.length) return false;
  const reference = makeReference();
  const pageLang = root.dataset.lang || 'en';
  const ok = await sendRequest(urls, {
    kind: 'trial',
    submissionId: `ptc-${Date.now()}-${t.key}`,
    name: who.firstName,
    firstName: who.firstName,
    phone: who.e164,
    whatsapp: who.whatsapp,
    course: rec.trial,
    level,
    // the language to answer in (the inbox and the e-mail show `lang`); the page's own language stays in payload.pageLang
    lang: who.prefLang || pageLang,
    source: location.pathname,
    message: `Placement test (${t.key}): ${level}, ${percent}%. Recommended: ${rec.trial}. Asked to be messaged about the result.`,
    payload: { reference, whatsappE164: who.e164, prefLang: who.prefLang, pageLang, track: t.key, percent, recommended: rec.course },
    attribution: getAttribution(),
    submitted_at: new Date().toISOString(),
  });
  return ok;
}

export function initPlacement(): void {
  const root = document.querySelector<HTMLElement>('[data-pt]');
  const dataEl = document.getElementById('pt-data');
  if (!root || !dataEl) return;
  const tests = JSON.parse(dataEl.textContent || '[]') as TrackTest[];
  const S = JSON.parse(document.getElementById('pt-i18n')?.textContent || '{}') as PlacementStrings;
  const wa = root.dataset.wa || '';
  const steps = Array.from(root.querySelectorAll<HTMLElement>('[data-step]'));
  const $ = <E extends Element>(sel: string) => root.querySelector<E>(sel)!;
  const state = { test: null as TrackTest | null, i: 0, answers: {} as Record<string, number>, result: null as null | { level: string; percent: number; rec: Rec } };

  const show = (name: string) => {
    steps.forEach((s) => (s.hidden = s.dataset.step !== name));
    const heading = root.querySelector<HTMLElement>(`[data-step="${name}"] .pt__focus`);
    heading?.setAttribute('tabindex', '-1');
    heading?.focus({ preventScroll: true });
    const top = root.getBoundingClientRect().top + window.scrollY - 100;
    window.scrollTo({ top, behavior: 'smooth' });
  };

  const next = $<HTMLButtonElement>('[data-next]');

  const renderQuestion = () => {
    const t = state.test!;
    const q: Question = t.questions[state.i];
    $('[data-q-track]').textContent = t.label;
    $('[data-q-count]').textContent = fmt(S, S.count, { i: state.i + 1, n: t.questions.length });
    $<HTMLElement>('[data-q-bar]').style.width = `${(state.i / t.questions.length) * 100}%`;
    $('[data-q-prompt]').textContent = q.prompt;
    const wrap = $('[data-q-options]');
    wrap.innerHTML = '';
    q.options.forEach((opt, idx) => {
      const label = document.createElement('label');
      label.className = 'choice';
      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `q-${q.id}`;
      input.value = String(idx);
      input.checked = state.answers[q.id] === idx;
      const box = document.createElement('span');
      box.className = 'choice__box';
      const text = document.createElement('span');
      text.textContent = opt;
      if (isArabicText(opt) && /[«ً-ْ]/.test(opt + q.prompt)) text.className = 'ar-opt';
      box.append(text);
      label.append(input, box);
      input.addEventListener('change', () => {
        state.answers[q.id] = idx;
        next.disabled = false;
        window.setTimeout(advance, 260);
      });
      wrap.append(label);
    });
    next.disabled = state.answers[q.id] === undefined;
  };

  const advance = () => {
    const t = state.test!;
    if (state.answers[t.questions[state.i].id] === undefined) return;
    if (state.i < t.questions.length - 1) {
      state.i += 1;
      renderQuestion();
      $<HTMLElement>('[data-q-prompt]').focus?.();
    } else showResult();
  };

  const showResult = () => {
    const t = state.test!;
    // only the knowledge questions are scored; self-assessment steers the recommendation (see placement-score.ts)
    const { pct, strengths, focus } = scoreTest(t.questions, state.answers);
    const level: Level = pct < 0.4 ? 'Beginner' : pct < 0.75 ? 'Intermediate' : 'Advanced';
    const rec = recommend(t.key, pct, state.answers, S);
    const percent = Math.round(pct * 100);
    const uniq = (xs: string[]) => Array.from(new Set(xs));
    const fill = (sel: string, items: string[], fallback: string) => {
      const ul = $(sel);
      ul.innerHTML = '';
      (items.length ? items : [fallback]).forEach((s) => {
        const li = document.createElement('li');
        li.textContent = s;
        ul.append(li);
      });
    };
    $('[data-r-level]').textContent = fmt(S, S.levelLine, { level: S.levels[level], track: t.label });
    $('[data-r-headline]').textContent = S.headlines[level];
    $('[data-r-score]').textContent = fmt(S, S.score, { p: percent });
    fill('[data-r-strengths]', uniq(strengths), S.noStrength);
    fill('[data-r-focus]', uniq(focus), S.noFocus);
    $('[data-r-course]').textContent = rec.course;
    $('[data-r-why]').textContent = rec.why;
    $<HTMLAnchorElement>('[data-r-link]').href = rec.href;
    const bookBase = `${S.prefix}/contact/`;
    $<HTMLAnchorElement>('[data-r-book]').href = `${bookBase}?course=${encodeURIComponent(rec.trial)}&level=${encodeURIComponent(S.levels[level])}${t.key === 'kids' ? '&learner=My%20child' : ''}#book`;
    $<HTMLAnchorElement>('[data-r-wa]').href = `https://wa.me/${wa}?text=${encodeURIComponent(S.msg.map((line) => fmt(S, line, { track: t.label, level: S.levels[level], p: percent, course: rec.course })).join('\n'))}`;
    $<HTMLElement>('[data-q-bar]').style.width = '100%';
    track('placement_result', { track: t.key, level });
    reportLevelTest(root, t, level, percent, rec);
    state.result = { level, percent, rec };
    resetContact();
    show('result');
  };

  /* "Message me about my result": name + WhatsApp (+ the language to answer in), optional, after the result. */
  const contact = root.querySelector<HTMLFormElement>('form[data-contact]');
  const contactMsg = root.querySelector<HTMLElement>('[data-contact-msg]');
  const contactSend = root.querySelector<HTMLButtonElement>('[data-contact-send]');
  const contactFields = Array.from(root.querySelectorAll<HTMLElement>('[data-contact-fields]'));
  const mark = (el: HTMLElement | null, bad: boolean) => {
    const field = el?.closest('.field');
    if (!field) return;
    if (bad) field.setAttribute('data-invalid', '');
    else field.removeAttribute('data-invalid');
    el?.setAttribute('aria-invalid', bad ? 'true' : 'false');
  };
  const say = (text: string, state: 'ok' | 'fail' | '') => {
    if (!contactMsg) return;
    contactMsg.textContent = text;
    contactMsg.hidden = !text;
    if (state) contactMsg.dataset.state = state;
    else delete contactMsg.dataset.state;
  };
  function resetContact() {
    contactFields.forEach((f) => (f.hidden = false));
    say('', '');
    if (contactSend) contactSend.disabled = false;
  }
  contact?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!state.test || !state.result || !contactSend) return;
    const nameEl = contact.querySelector<HTMLInputElement>('[name="firstName"]')!;
    const waEl = contact.querySelector<HTMLInputElement>('[name="whatsapp"]')!;
    const langEl = contact.querySelector<HTMLSelectElement>('[name="prefLang"]');
    const badName = nameEl.value.trim().length < 2;
    const phone = checkPhone(waEl.value, guessDial());
    mark(nameEl, badName);
    mark(waEl, !phone.ok);
    if (badName || !phone.ok) {
      (badName ? nameEl : waEl).focus();
      return;
    }
    contactSend.disabled = true;
    const { level, percent, rec } = state.result;
    const received = await sendContact(root, state.test, level, percent, rec, {
      firstName: nameEl.value.trim(),
      e164: phone.e164 ?? '',
      whatsapp: waEl.value.trim(),
      prefLang: langEl?.value || '',
    });
    track('placement_contact', { track: state.test.key, level, received });
    if (received) {
      contactFields.forEach((f) => (f.hidden = true));
      say(root.dataset.done || '', 'ok');
    } else {
      contactSend.disabled = false;
      say(root.dataset.fail || '', 'fail');
    }
  });
  contact?.querySelectorAll<HTMLInputElement>('input').forEach((el) =>
    el.addEventListener('input', () => {
      if (el.closest('.field')?.hasAttribute('data-invalid')) mark(el, false);
    })
  );

  next.addEventListener('click', advance);

  root.querySelectorAll<HTMLInputElement>('input[name="pt-track"]').forEach((r) =>
    r.addEventListener('change', () => {
      state.test = tests.find((t) => t.key === r.value) ?? null;
      state.i = 0;
      state.answers = {};
      track('placement_start', { track: r.value });
      renderQuestion();
      show('quiz');
    })
  );

  root.querySelector('[data-back]')?.addEventListener('click', () => {
    if (state.i > 0) {
      state.i -= 1;
      renderQuestion();
    } else show('track');
  });

  root.querySelector('[data-restart]')?.addEventListener('click', () => {
    state.test = null;
    root.querySelectorAll<HTMLInputElement>('input[name="pt-track"]').forEach((r) => (r.checked = false));
    show('track');
  });

  const pre = new URLSearchParams(location.search).get('track');
  const preInput = pre ? root.querySelector<HTMLInputElement>(`input[name="pt-track"][value="${pre}"]`) : null;
  if (preInput) {
    preInput.checked = true;
    preInput.dispatchEvent(new Event('change'));
  }
}
