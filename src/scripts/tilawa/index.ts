/**
 * Tilawa — the on-device recitation companion (/tilawa/).
 *
 * Adapted from the Tilawa demo (github.com/yazinsai/tilawa, MIT). The engine and onnxruntime-web load only when the
 * visitor presses Start; the model, reference and runtime come from https://tilawa.dev/v1/ (the SDK default) and are
 * kept in the Cache API, so the next start works offline. Audio never leaves the device.
 *
 * Beyond the demo, this page is built for reciting on a phone from memory: the current word stays in view inside long
 * ayahs, the screen stays awake, a silent or lost microphone and an engine failure are said out loud, and every way
 * back (again, retry, cancel) returns to what the visitor was doing.
 */
import { ayahsRecited, type CheckerEvent, type EngineEvent, type MemorizationPassage, type PositionEvent, type TilawaSession, type WordRef } from '@tilawa/core';
import type { LoadProgress, Microphone, MicrophoneOptions, Tilawa } from '@tilawa/core/web';
import { ayahKey, displayIndex, indexQuran, surahList, type QuranText, type QuranVerse } from './quran-words';
import { prepareMic } from './mic';

type Pair = [string, string];
interface Strings {
  lang: string;
  listening: string;
  hintFree: string;
  hintPassage: string;
  hintLost: string;
  hintFinding: string;
  hintAmbiguous: string;
  statusGpu: string;
  statusCpu: string;
  noPlace: string;
  recited: string;
  zero: string;
  /** "{n} words are worth a second look", by Intl.PluralRules category (Arabic needs all of them) */
  count: Record<'one' | 'two' | 'few' | 'many' | 'other', string>;
  failed: string;
  micLost: string;
  quiet: string;
  again: string;
  againPassage: string;
  passageDone: string;
  /** the recitation went on into another surah: {from} {ref} was left for {to} */
  left: string;
  followNew: string;
  leftCount: string;
  leftNote: Pair;
  listError: string;
  surahFallback: string;
  loadingDownload: string;
  loadingCached: string;
  loadingAlmost: string;
  mic: { denied: Pair; unavailable: Pair; busy: Pair; failed: Pair; insecure: Pair };
  classes: Record<'wrong_word' | 'omitted_word' | 'added_word' | 'skipped_passage', Pair>;
}

type MistakeClass = keyof Strings['classes'];
interface NoteGroup {
  cls: MistakeClass | 'left_surah';
  surah: number;
  ayah: number;
  items: { id: string; word: number }[];
  li: HTMLLIElement;
  btn: HTMLButtonElement;
  /** left_surah: the surah the recitation went into */
  to?: number;
}

type View = 'idle' | 'loading' | 'load-error' | 'mic-pending' | 'mic-error' | 'listening' | 'stopped';
const VIEWS: View[] = ['idle', 'loading', 'load-error', 'mic-pending', 'mic-error', 'listening', 'stopped'];
const STAGE_WEIGHT = { model: 0.75, reference: 0.2, warmup: 0.05 } as const;
/**
 * "I can't hear you": until the first sound above SILENCE_DB, this long without it means a muted or
 * wrong microphone. After that a quiet stretch is just the reciter pausing to remember, so only a dead
 * input (below DEAD_DB, quieter than any real room) is worth a warning.
 */
const SILENCE_DB = -60;
const DEAD_DB = -90;
const QUIET_AFTER_MS = 8000;
/**
 * Leaving a surah. Words heard in a surah before it is the one being recited (in free recitation: a first
 * match on a look-alike verse must stay correctable), words heard in another before saying so, and how close
 * to the end of the last ayah counts as finished (its last word is not always reported on its own).
 */
const HOME_WORDS = 3;
const AWAY_WORDS = 3;
const END_SLACK = 3;

const wordKey = (w: WordRef) => `${w.ayah}:${w.word}`;
/** within one surah */
const earlier = (a: WordRef, b: WordRef) => a.ayah < b.ayah || (a.ayah === b.ayah && a.word < b.word);

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function initTilawa() {
  const root = document.querySelector<HTMLElement>('[data-tilawa]');
  const data = document.getElementById('tw-i18n');
  if (!root || !data) return;
  const S = JSON.parse(data.textContent || '{}') as Strings;
  const ar = S.lang === 'ar';
  const digits = (n: number | string) => (ar ? String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]) : String(n));
  const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');

  const $ = <T extends HTMLElement = HTMLElement>(name: string) => root.querySelector(`[data-tw="${name}"]`) as T;
  const quranUrl = root.dataset.quran || '/tilawa/quran.json';

  const isShown = (e: CheckerEvent): e is CheckerEvent & { errorClass: MistakeClass } => e.errorClass in S.classes;

  function show(view: View) {
    for (const v of VIEWS) $(`view-${v}`).hidden = v !== view;
    const reciting = view === 'listening' || view === 'stopped';
    $('recitation').hidden = !reciting;
    $('notes-wrap').classList.toggle('tw__off', !reciting);
    root!.dataset.view = view;
    // a take owns the phone screen: the floating dock and the booking bar would sit on top of it
    document.body.classList.toggle('tw-reciting', view === 'loading' || view === 'mic-pending' || view === 'listening');
    $<HTMLButtonElement>('btn-passage').disabled = view === 'loading' || view === 'mic-pending' || view === 'listening';
  }

  /** The card changed shape under the visitor (a take began or ended): make sure its top is on screen. */
  function bringIntoView() {
    const { top } = root!.getBoundingClientRect();
    if (top < 0 || top > window.innerHeight * 0.4) root!.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
  }

  // ── Loading: the Qur'an display text and the engine ──────────────────────────────────────────────
  let quranPromise: Promise<QuranText> | null = null;
  function loadQuran(): Promise<QuranText> {
    quranPromise ??= fetch(quranUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`${r.status} fetching the Qur’an text`);
        return r.json() as Promise<QuranVerse[]>;
      })
      .then(indexQuran);
    quranPromise.catch(() => (quranPromise = null));
    return quranPromise;
  }

  let tilawaPromise: Promise<Tilawa> | null = null;
  let loadAbort: AbortController | null = null;

  function loadTilawa(): Promise<Tilawa> {
    if (tilawaPromise) return tilawaPromise;
    const abort = (loadAbort = new AbortController());
    const done = { model: 0, reference: 0, warmup: 0 };
    let cached = true;
    tilawaPromise = import('@tilawa/core/web').then((web) =>
      web.createTilawa({
        signal: abort.signal,
        onProgress: (p: LoadProgress) => {
          done[p.stage] = p.fraction;
          if (!p.fromCache && p.stage !== 'warmup' && p.fraction < 1) cached = false;
          const overall = Object.entries(done).reduce((n, [k, f]) => n + f * STAGE_WEIGHT[k as keyof typeof done], 0);
          const pct = Math.floor(overall * 100);
          $('progress').style.setProperty('--progress', String(overall));
          $('progress-track').setAttribute('aria-valuenow', String(pct));
          $('progress-label').textContent = ar ? `${digits(pct)}٪` : `${pct}%`;
          // warming up is one long step with nothing to count: say so, and keep the bar visibly alive
          const warming = done.model >= 1 && done.reference >= 1 && done.warmup < 1;
          $('progress-track').classList.toggle('is-busy', warming);
          $('loading-detail').textContent = warming ? S.loadingAlmost : cached ? S.loadingCached : S.loadingDownload;
        },
      }),
    );
    tilawaPromise.then(
      (t) => ($('status').textContent = t.model.backend.includes('webgpu') ? S.statusGpu : S.statusCpu),
      () => (tilawaPromise = null),
    );
    return tilawaPromise;
  }

  // ── A take: one session, one microphone ──────────────────────────────────────────────────────────
  interface Take {
    session: TilawaSession;
    mic: Microphone | null;
    context: AudioContext | undefined;
    events: EngineEvent[];
    view: RecitationView;
  }
  let take: Take | null = null;
  let starting = false;
  let stopping = false;
  /** bumps on cancel, so a start that is still waiting on something gives up quietly */
  let generation = 0;
  let pendingMic: ReturnType<typeof prepareMic> = null;
  /** what the last take was, for "again" and "retry" */
  let lastPassage: MemorizationPassage | undefined;

  async function start(passage?: MemorizationPassage) {
    if (starting || take) return;
    starting = true;
    lastPassage = passage;
    const run = ++generation;
    const abandoned = () => run !== generation;
    // Before any await: keeps the tap's user gesture for iOS audio (listen() takes ownership).
    let prepared = prepareMic();
    pendingMic = prepared;
    const context = prepared?.context;
    const stream = prepared?.stream;
    try {
      show('loading');
      const [tilawa, quran] = await Promise.all([loadTilawa(), loadQuran()]);
      if (abandoned()) return;
      show('mic-pending');
      const session = passage ? tilawa.startMemorization(passage, { confirm: { after: 'next-word' } }) : tilawa.startFreeRecitation();
      const current: Take = { session, mic: null, context, events: [], view: new RecitationView(quran, passage ?? null) };
      session.subscribe((e) => {
        current.events.push(e);
        current.view.handle(e);
      });
      try {
        const options: MicrophoneOptions = { onLevel: meter, onError: (e) => failed(current, e) };
        if (prepared) options.prepared = prepared;
        prepared = null;
        current.mic = await tilawa.listen(session, options);
      } catch (e) {
        session.dispose();
        if (!abandoned()) showMicError(e);
        return;
      }
      if (abandoned()) {
        // cancelled while the permission prompt was open, and allowed afterwards
        void current.mic.stop().catch(() => {});
        session.dispose();
        return;
      }
      take = current;
      show('listening');
      watch(current, stream);
      bringIntoView();
    } catch (e) {
      if (abandoned()) return;
      if (e instanceof Error && e.name === 'AbortError') return show('idle');
      console.error(e);
      $('load-error-detail').textContent = e instanceof Error ? e.message : String(e);
      show('load-error');
    } finally {
      prepared?.release(); // still ours only when listen() never took it
      if (!abandoned()) {
        starting = false;
        pendingMic = null;
      }
    }
  }

  /** Leave "getting ready" or "allow the microphone" at any point. */
  function cancel() {
    if (!starting) return;
    generation++;
    starting = false;
    loadAbort?.abort();
    pendingMic?.release();
    pendingMic = null;
    show('idle');
  }

  async function stop(reason?: string) {
    const t = take;
    if (!t || stopping) return;
    stopping = true;
    unwatch();
    const btn = $<HTMLButtonElement>('btn-stop');
    btn.disabled = true;
    try {
      await t.mic?.stop(); // ends the session: its final events arrive through subscribe
    } catch (e) {
      console.error(e);
    }
    take = null;
    stopping = false;
    btn.disabled = false;
    const recited = ayahsRecited(t.events);
    // count what is on screen, so the sentence and the notes below it can never disagree
    const words = t.view.wordsNoted();
    $('summary').textContent = [reason, summary(t.view.quran, recited, words, t.view.departures())].filter(Boolean).join(' ');
    t.session.dispose();
    meter(-100);
    $('again-label').textContent = lastPassage ? S.againPassage : S.again;
    $('btn-free').hidden = !lastPassage;
    show('stopped');
    if (recited.length || words) t.view.settle();
    else $('recitation').hidden = true; // nothing was found: an empty "Listening" panel would only mislead
    bringIntoView();
  }

  /** The engine could not process audio any further: end the take and say so, keeping what was noted. */
  function failed(t: Take, e: unknown) {
    if ((e as { name?: string })?.name === 'SessionEndedError') return;
    console.error(e);
    if (take === t) void stop(S.failed);
  }

  // ── While listening: keep the screen on, notice silence and a lost microphone ────────────────────
  let quietTimer = 0;
  let heard = false; // has this take heard anything yet
  let aliveAt = 0; // listening start, then the last moment the input was alive
  let wakeLock: WakeLockSentinel | null = null;

  async function keepAwake() {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (!lock) return;
      if (!take) return void lock.release();
      wakeLock = lock;
    } catch {
      /* battery saver, or not allowed: the screen behaves as usual */
    }
  }

  function watch(t: Take, stream?: Promise<MediaStream>) {
    heard = false;
    aliveAt = performance.now();
    $('quiet').hidden = true;
    quietTimer = window.setInterval(() => ($('quiet').hidden = performance.now() - aliveAt < QUIET_AFTER_MS), 1000);
    // a call, an unplugged headset or revoked permission ends the track without telling the engine
    void stream?.then(
      (s) => s.getAudioTracks().forEach((track) => track.addEventListener('ended', () => take === t && void stop(S.micLost))),
      () => {},
    );
    void keepAwake();
  }

  function unwatch() {
    clearInterval(quietTimer);
    $('quiet').hidden = true;
    void wakeLock?.release().catch(() => {});
    wakeLock = null;
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !take) return;
    void take.context?.resume().catch(() => {}); // iOS suspends audio while the page is in the background
    aliveAt = performance.now();
    void keepAwake(); // a wake lock is dropped whenever the page is hidden
  });

  const surahName = (quran: QuranText, surah: number) => {
    const a = quran.get(ayahKey(surah, 1));
    return (ar ? a?.surahName : a?.surahNameEn) ?? fill(S.surahFallback, { n: digits(surah) });
  };
  const ref = (surah: number, from: number, to?: number) => digits(`${surah}:${from}${to && to !== from ? `–${to}` : ''}`);

  const plural = new Intl.PluralRules(S.lang);
  const counted = (n: number) => (n === 0 ? S.zero : fill(S.count[plural.select(n) as keyof Strings['count']] ?? S.count.other, { n: digits(n) }));

  function summary(quran: QuranText, recited: { surah: number; ayah: number }[], words: number, left: number): string {
    if (!recited.length) return S.noPlace;
    // what was recited, not the path taken: going back to repeat an ayah must not read as "2–4 and 3–5"
    const bySurah = new Map<number, Set<number>>(); // surahs in the order first heard
    for (const r of recited) bySurah.set(r.surah, (bySurah.get(r.surah) ?? new Set()).add(r.ayah));
    const runs: string[] = [];
    for (const [surah, set] of bySurah) {
      const ayahs = [...set].sort((a, b) => a - b);
      for (let i = 0; i < ayahs.length; i++) {
        const first = ayahs[i];
        while (ayahs[i + 1] === ayahs[i] + 1) i++;
        runs.push(`${surahName(quran, surah)} ${ref(surah, first, ayahs[i])}`);
      }
    }
    const list = new Intl.ListFormat(S.lang, { type: 'conjunction' }).format(runs);
    // "nothing to look at again" must not be said over a note about leaving the surah
    const verdict = [words || !left ? counted(words) : '', left ? fill(S.leftCount, { n: digits(left) }) : ''];
    return [fill(S.recited, { runs: list }), ...verdict].filter(Boolean).join(' ');
  }

  function showMicError(e: unknown) {
    const { reason, cause, message } = e as { reason?: string; message?: string; cause?: { name?: string; message?: string } };
    const why = cause?.name ?? '';
    // "no microphone" only when that is what the browser said: anything else is shown as it is
    const key =
      reason === 'denied' ? 'denied'
      : reason === 'insecure-context' ? 'insecure'
      : /NotFound|DevicesNotFound|Overconstrained/.test(why) || (reason === 'unavailable' && !cause) ? 'unavailable'
      : /NotReadable|TrackStart/.test(why) ? 'busy'
      : 'failed';
    const [title, detail] = S.mic[key];
    $('mic-error-title').textContent = title;
    $('mic-error-detail').textContent = detail;
    const code = $('mic-error-code');
    code.textContent = key === 'failed' ? [why, cause?.message ?? message].filter(Boolean).join(': ').slice(0, 200) : '';
    code.hidden = !code.textContent;
    console.error(e);
    show('mic-error');
  }

  const levelBar = $('level').firstElementChild as HTMLElement;
  function meter(db: number) {
    levelBar.style.setProperty('--level', String(Math.max(0, Math.min(1, (db + 60) / 50))));
    if (db > SILENCE_DB) heard = true;
    if (db > (heard ? DEAD_DB : SILENCE_DB)) {
      aliveAt = performance.now();
      $('quiet').hidden = true;
    }
  }

  // ── The recitation display: the current ayah, the current word, and confirmed notes ──────────────
  class RecitationView {
    private shown: string | null = null;
    private spans: HTMLSpanElement[] = [];
    private readonly marks = new Map<string, CheckerEvent>();
    private readonly passage: MemorizationPassage | null;
    /** One card per run of neighbouring words with the same kind of mistake (a skipped part is one card). */
    private groups: NoteGroup[] = [];
    private readonly byId = new Map<string, NoteGroup>();
    private readonly ayah = $('ayah');
    readonly quran: QuranText;
    /** The surah being recited: the earliest and latest word heard in it. */
    private home: { first: WordRef; at: WordRef; heard: Set<string> } | null = null;
    /** What has been heard of another surah since going on from `home`. */
    private away: { at: WordRef; heard: Set<string> } | null = null;
    /** Set while the display holds a place that was left: the note about it. */
    private left: NoteGroup | null = null;

    constructor(quran: QuranText, passage: MemorizationPassage | null) {
      this.quran = quran;
      this.passage = passage;
      this.ayah.replaceChildren();
      delete this.ayah.dataset.ref;
      this.fit();
      $('notes').replaceChildren();
      $('notes-wrap').hidden = true;
      $('left').hidden = true;
      $('place').textContent = passage ? `${surahName(quran, passage.surah)} ${ref(passage.surah, passage.fromAyah, passage.toAyah)}` : S.listening;
      this.say(passage ? S.hintPassage : S.hintFree);
    }

    handle(e: EngineEvent) {
      if (e.type === 'position') this.position(e);
      else if (e.type === 'checker') this.checker(e);
    }

    /** Shows the hint line (it hides while the place is locked). */
    private say(text: string) {
      const hint = $('hint');
      if (hint.textContent !== text) hint.textContent = text; // unchanged text is not announced again
      hint.hidden = false;
    }

    private position(e: PositionEvent) {
      if (this.left && e.state !== 'locked') return; // the warning on screen is the thing to read
      if (e.state === 'lost') this.say(S.hintLost);
      else if (e.state === 'ambiguous') this.say(S.hintAmbiguous);
      else if (e.state === 'acquiring' && !this.shown) this.say(S.hintFinding);
      // Only a locked position moves the display: ambiguous candidates would flicker between ayahs.
      const top = e.observed[0];
      if (!top || e.state !== 'locked' || !this.track(e, top)) return;
      $('hint').hidden = true;
      this.showWord(top.word);
      if (this.atPassageEnd(top.word)) this.say(S.passageDone);
    }

    /**
     * Going on into another surah before this one is finished is a slip a reciter needs to hear about
     * (look-alike verses lead there), and the engine simply follows. So the page says it, and the display
     * stays at the place that was left. True when the display should move to this position.
     */
    private track(e: PositionEvent, found: PositionEvent['observed'][number]): boolean {
      const w = found.word;
      const home = this.home;
      // the engine was following one copy of a shared wording and has now settled on the other surah's
      const copy = e.relocated && e.relocated.from.surah !== e.relocated.to.surah ? e.relocated : undefined;
      if (!home || w.surah === home.at.surah) {
        if (this.left) {
          if (copy) this.removeGroup(this.left); // it was never away
          this.rejoin();
        }
        this.away = null;
        this.arrive(e, found);
        return true;
      }
      if (!this.left && !this.unfinished(copy)) {
        this.home = this.away = null;
        this.arrive(e, found);
        return true;
      }
      if (this.away?.at.surah !== w.surah) this.away = { at: w, heard: new Set() };
      this.away.at = w;
      this.away.heard.add(wordKey(w));
      if (this.left || this.away.heard.size >= AWAY_WORDS) this.warn(home.at, w.surah);
      return false;
    }

    private arrive(e: PositionEvent, found: PositionEvent['observed'][number]) {
      const w = found.word;
      const start = found.span?.start.surah === w.surah ? found.span.start : w;
      this.home ??= { first: start, at: w, heard: new Set() };
      if (earlier(start, this.home.first)) this.home.first = start;
      this.home.at = w;
      if (!e.spanHold) this.home.heard.add(wordKey(w)); // words that could be either copy prove nothing
    }

    /** Would going on to another surah now leave this one unfinished? */
    private unfinished(copy: PositionEvent['relocated']): boolean {
      const { first, at, heard } = this.home!;
      const { surah, ayah, word } = at;
      const p = this.passage;
      if (p) {
        // only the declared surah can be left; reading on past the passage has finished it
        if (surah !== p.surah || ayah > p.toAyah) return false;
      } else {
        if (heard.size < HOME_WORDS) return false;
        // all that was heard here lies inside the shared wording: the engine had the wrong copy
        if (copy && copy.from.surah === surah && !earlier(first, copy.from)) return false;
      }
      const lastAyah = p ? ayah === p.toAyah : !this.quran.has(ayahKey(surah, ayah + 1));
      const words = this.quran.get(ayahKey(surah, ayah))?.words.length ?? 0;
      return !(lastAyah && displayIndex(surah, ayah, word) >= words - END_SLACK);
    }

    /** Says that the surah was left, and notes it once. */
    private warn(from: WordRef, to: number) {
      const vars = { from: surahName(this.quran, from.surah), ref: ref(from.surah, from.ayah), to: surahName(this.quran, to) };
      if (!this.left) {
        this.showWord(from);
        this.left = this.noteDeparture(from, to);
        navigator.vibrate?.([200, 100, 200]); // someone reciting from memory is often not looking
      }
      this.left.to = to;
      this.drawNote(this.left);
      const text = fill(S.left, vars);
      if ($('left-text').textContent !== text) $('left-text').textContent = text; // unchanged text is not announced again
      $('follow-label').textContent = fill(S.followNew, vars);
      $('left').hidden = false;
      $('hint').hidden = true;
    }

    private rejoin() {
      this.left = null;
      $('left').hidden = true;
    }

    /** "Carry on in the new surah": it was on purpose, so it is neither a note nor a place to go back to. */
    acceptMove() {
      const away = this.away;
      if (!this.left || !away) return;
      this.removeGroup(this.left);
      this.rejoin();
      this.home = { first: away.at, at: away.at, heard: away.heard };
      this.away = null;
      $('hint').hidden = true;
      this.showWord(away.at);
    }

    /** The last word of the declared passage: nothing more will light up, so say what to do next. */
    private atPassageEnd(w: WordRef) {
      const p = this.passage;
      return !!p && w.surah === p.surah && w.ayah === p.toAyah && displayIndex(w.surah, w.ayah, w.word) === this.spans.length - 1;
    }

    /** Draws an ayah (once) and re-applies the marks that fall in it. */
    private render(surah: number, ayahNo: number): boolean {
      const key = ayahKey(surah, ayahNo);
      if (this.shown === key) return true;
      const ayah = this.quran.get(key);
      if (!ayah) return false;
      this.shown = key;
      this.spans = ayah.words.map((text, i) => {
        const span = document.createElement('span');
        span.className = 'tw-word';
        span.textContent = text;
        span.dataset.index = String(i);
        return span;
      });
      this.ayah.replaceChildren(...this.spans.flatMap((s, i) => (i ? [document.createTextNode(' '), s] : [s])));
      const marker = document.createElement('span');
      marker.className = 'tw-ayah-num';
      marker.textContent = ` ﴿${String(ayahNo).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}﴾`;
      this.ayah.append(marker);
      this.ayah.dataset.ref = key;
      $('place').textContent = `${surahName(this.quran, surah)} ${ref(surah, ayahNo)}`;
      this.ayah.scrollTop = 0;
      this.paint();
      return true;
    }

    /** A long ayah scrolls inside its own box: make that box reachable by keyboard only when it does. */
    private fit() {
      if (this.ayah.scrollHeight > this.ayah.clientHeight + 1) {
        this.ayah.tabIndex = 0;
        this.ayah.setAttribute('role', 'region');
        this.ayah.setAttribute('aria-label', $('place').textContent ?? '');
      } else for (const a of ['tabindex', 'role', 'aria-label']) this.ayah.removeAttribute(a);
    }

    /** Keeps a word on screen inside a long ayah, a little above the middle so what comes next shows too. */
    private follow(span: HTMLSpanElement | undefined) {
      this.fit();
      if (!span || this.ayah.scrollHeight <= this.ayah.clientHeight + 1) return;
      this.ayah.scrollTo({ top: span.offsetTop - this.ayah.clientHeight * 0.35, behavior: reducedMotion() ? 'auto' : 'smooth' });
    }

    private showWord(w: WordRef) {
      if (!this.render(w.surah, w.ayah)) return;
      this.setActive(null);
      const at = displayIndex(w.surah, w.ayah, w.word);
      this.spans.forEach((s, i) => {
        s.classList.toggle('is-said', i < at);
        s.classList.toggle('is-current', i === at);
      });
      this.follow(this.spans[at]);
    }

    /** The take is over: show the first note, or the last ayah at rest (no "current word" left behind). */
    settle() {
      this.rejoin();
      if (this.groups.length) return this.review(this.groups[0]);
      this.spans.forEach((s) => s.classList.remove('is-current'));
      this.fit();
      $('hint').hidden = true;
    }

    /** Shows a note's ayah with its mistakes marked. */
    review(group: NoteGroup) {
      if (!this.render(group.surah, group.ayah)) return;
      this.spans.forEach((s) => s.classList.remove('is-said', 'is-current'));
      $('hint').hidden = true;
      this.setActive(group);
      const at = displayIndex(group.surah, group.ayah, group.items[0].word);
      // for a departure there is no wrong word to mark: show how far the recitation had come
      if (group.cls === 'left_surah') this.spans.forEach((s, i) => s.classList.toggle('is-said', i <= at));
      this.follow(this.spans[at]);
    }

    /** How many distinct words the notes point at. */
    wordsNoted() {
      return new Set(this.groups.filter((g) => g.cls !== 'left_surah').flatMap((g) => g.items.map((i) => `${g.surah}:${g.ayah}:${i.word}`))).size;
    }

    departures() {
      return this.groups.filter((g) => g.cls === 'left_surah').length;
    }

    private setActive(group: NoteGroup | null) {
      for (const g of this.groups) {
        g.btn.classList.toggle('is-active', g === group);
        g.btn.setAttribute('aria-pressed', String(g === group));
      }
    }

    private checker(e: CheckerEvent) {
      if (!isShown(e)) return;
      if (e.state === 'confirmed') {
        this.marks.set(e.id, e);
        this.paint();
        this.addNote(e);
      } else if (e.state === 'resolved' && this.marks.delete(e.id)) {
        // A self-correction: take the note back.
        this.removeNote(e.id);
        this.paint();
      }
    }

    private spanFor(w: WordRef): HTMLSpanElement | undefined {
      if (this.shown !== ayahKey(w.surah, w.ayah)) return undefined;
      return this.spans[displayIndex(w.surah, w.ayah, w.word)];
    }

    /** Re-draws every mark on the ayah on screen (a word can carry two; taking one back must keep the other). */
    private paint() {
      for (const s of this.spans) {
        s.classList.remove('is-marked');
        s.removeAttribute('title');
        delete s.dataset.mark;
      }
      for (const e of this.marks.values()) {
        const span = this.spanFor(e.location);
        if (!span || !isShown(e)) continue;
        span.classList.add('is-marked');
        span.dataset.mark = e.errorClass;
        span.title = S.classes[e.errorClass][1];
      }
    }

    private addNote(e: CheckerEvent & { errorClass: MistakeClass }) {
      const { surah, ayah, word } = e.location;
      const last = this.groups.at(-1);
      const prev = last?.items.at(-1);
      let group: NoteGroup;
      if (last && prev && last.cls === e.errorClass && last.surah === surah && last.ayah === ayah && word >= prev.word && word - prev.word <= 1) {
        group = last;
      } else group = this.addGroup(e.errorClass, surah, ayah);
      group.items.push({ id: e.id, word });
      group.items.sort((a, b) => a.word - b.word);
      this.byId.set(e.id, group);
      this.drawNote(group);
    }

    /** An empty note card at the end of the list. */
    private addGroup(cls: NoteGroup['cls'], surah: number, ayah: number): NoteGroup {
      const li = document.createElement('li');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tw-note';
      btn.dataset.class = cls;
      li.append(btn);
      const group: NoteGroup = { cls, surah, ayah, items: [], li, btn };
      btn.addEventListener('click', () => {
        this.review(group);
        bringIntoView(); // the ayah being shown is above the list on a phone
      });
      this.groups.push(group);
      $('notes').append(li);
      $('notes-wrap').hidden = false;
      return group;
    }

    private noteDeparture(from: WordRef, to: number): NoteGroup {
      const same = this.groups.find((g) => g.cls === 'left_surah' && g.surah === from.surah && g.ayah === from.ayah && g.to === to);
      if (same) return same; // slipping the same way again is one thing to look at
      const group = this.addGroup('left_surah', from.surah, from.ayah);
      group.items.push({ id: '', word: from.word });
      return group;
    }

    private drawNote(g: NoteGroup) {
      const [label, text] = g.cls === 'left_surah' ? S.leftNote : S.classes[g.cls];
      const head = document.createElement('span');
      head.className = 'tw-note__head';
      head.textContent = `${label} · ${ref(g.surah, g.ayah)}`;
      const words = g.cls === 'left_surah' ? [] : (this.quran.get(ayahKey(g.surah, g.ayah))?.words ?? []);
      const shown = [...new Set(g.items.map((i) => displayIndex(g.surah, g.ayah, i.word)))].map((i) => words[i]).filter(Boolean);
      if (shown.length) {
        const arWords = document.createElement('span');
        arWords.className = 'tw-note__word quranic';
        arWords.lang = 'ar';
        arWords.dir = 'rtl';
        // a skipped part is reported at its first word only: the ellipsis says it carries on from there
        arWords.textContent = shown.join(' ') + (g.cls === 'skipped_passage' ? ' …' : '');
        head.append(arWords);
      }
      const body = document.createElement('span');
      body.className = 'tw-note__text';
      body.textContent = g.to ? fill(text, { to: surahName(this.quran, g.to) }) : text;
      g.btn.replaceChildren(head, body);
      g.btn.dataset.note = g.items.map((i) => i.id).join(' ');
    }

    private removeNote(id: string) {
      const g = this.byId.get(id);
      if (!g) return;
      this.byId.delete(id);
      g.items = g.items.filter((i) => i.id !== id);
      if (g.items.length) this.drawNote(g);
      else this.removeGroup(g);
    }

    private removeGroup(g: NoteGroup) {
      g.li.remove();
      this.groups = this.groups.filter((x) => x !== g);
      $('notes-wrap').hidden = !this.groups.length;
    }
  }

  // ── Declared passage picker ──────────────────────────────────────────────────────────────────────
  async function fillPassagePicker() {
    const select = $<HTMLSelectElement>('passage-surah');
    if (select.dataset.ready) return;
    try {
      const list = surahList(await loadQuran());
      select.replaceChildren(
        ...list.map((s) => {
          const o = document.createElement('option');
          o.value = String(s.surah);
          o.textContent = `${digits(s.surah)}. ${ar ? s.name : s.nameEn}`;
          o.dataset.ayahs = String(s.ayahs);
          return o;
        }),
      );
      select.dataset.ready = '1';
      resetRange();
    } catch {
      select.firstElementChild!.textContent = S.listError;
    }
  }

  const ayahCount = () => Number($<HTMLSelectElement>('passage-surah').selectedOptions[0]?.dataset.ayahs ?? 286);

  /** A newly picked surah starts at its beginning. */
  function resetRange() {
    $<HTMLInputElement>('passage-from').value = '1';
    $<HTMLInputElement>('passage-to').value = String(Math.min(ayahCount(), 7));
    syncRange();
  }

  /** Keeps "to" within the surah and never before "from" (the browser explains a typed one that is). */
  function syncRange() {
    const max = ayahCount();
    const from = $<HTMLInputElement>('passage-from');
    const to = $<HTMLInputElement>('passage-to');
    from.max = to.max = String(max);
    if (Number(from.value) > max) from.value = String(max);
    if (Number(to.value) > max || Number(to.value) < Number(from.value)) to.value = String(Math.min(max, Number(from.value) + 6));
    to.min = from.value || '1';
  }

  $('passage').addEventListener('toggle', () => {
    if (($('passage') as HTMLDetailsElement).open) void fillPassagePicker();
  });
  $('passage-surah').addEventListener('change', resetRange);
  $('passage-from').addEventListener('change', syncRange);
  $<HTMLFormElement>('passage-form').addEventListener('submit', (ev) => {
    ev.preventDefault();
    const surah = Number($<HTMLSelectElement>('passage-surah').value);
    const fromAyah = Number($<HTMLInputElement>('passage-from').value);
    const toAyah = Number($<HTMLInputElement>('passage-to').value);
    if (!surah || !fromAyah || toAyah < fromAyah) return;
    ($('passage') as HTMLDetailsElement).open = false;
    bringIntoView();
    void start({ surah, fromAyah, toAyah });
  });

  // ── Buttons ──────────────────────────────────────────────────────────────────────────────────────
  for (const name of ['btn-start', 'btn-free']) $(name).addEventListener('click', () => void start());
  for (const name of ['btn-again', 'btn-retry-load', 'btn-retry-mic']) $(name).addEventListener('click', () => void start(lastPassage));
  for (const name of ['btn-cancel', 'btn-cancel-mic']) $(name).addEventListener('click', cancel);
  $('btn-stop').addEventListener('click', () => void stop());
  $('btn-follow').addEventListener('click', () => take?.view.acceptMove());
  // leaving the page (also into the back/forward cache) ends the take, so it never comes back "listening" with no mic
  window.addEventListener('pagehide', () => (take ? void stop() : cancel()));

  show('idle');
}
