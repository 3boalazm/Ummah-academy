// Unit tests for the logic editors depend on: prices, Arabic grammar, FAQ text, typography,
// social-card extraction. Run: npm test (Node ≥ 22.18 — runs the TypeScript modules directly).
import assert from 'node:assert/strict';
import { arDollarNoun, prices, fillPrices, PRICE_FACTS } from '../src/data/prices.ts';
import { faqHtml, faqGroups } from '../src/data/faq.ts';
import { typo, price, LANGS, lp } from '../src/i18n/index.ts';
import { ogCardPath } from '../src/data/og.ts';
import { extract } from './og/build.mjs';
import { frenchSpacing } from './markdown-french-spacing.mjs';

import { NEXT_STEPS } from '../src/data/next-steps.ts';
import { LEARNING_PATH } from '../src/data/learning-path.ts';
import { getTests } from '../src/data/placement.ts';
import { scoreTest } from '../src/data/placement-score.ts';
import { checkPhone } from '../src/data/phone.ts';
import { passageFrom, withPassage } from '../src/scripts/mushaf-passage.ts';

const NB = '\u00a0';
let n = 0;
const t = (name, fn) => {
  fn();
  n++;
  if (process.argv.includes('-v')) console.log(`  ✓ ${name}`);
};

t('Mushaf passage links: only small whole numbers are read, kept inside the surah', () => {
  const counts = [7, 286, 200];
  assert.equal(passageFrom('', counts), null);
  for (const q of ['?surah=0', '?surah=4', '?surah=2x', '?surah=-1', '?surah=1.5']) assert.equal(passageFrom(q, counts), null, q);
  assert.deepEqual(passageFrom('?surah=2', counts), { surah: 2, repeat: 1, memorise: false });
  assert.deepEqual(passageFrom('?surah=1&from=3&to=99&repeat=500', counts), { surah: 1, from: 3, to: 7, repeat: 20, memorise: false });
  assert.deepEqual(passageFrom('?surah=2&from=10&to=4', counts), { surah: 2, from: 10, to: 10, repeat: 1, memorise: false });
  assert.deepEqual(passageFrom('?surah=2&from=5', counts), { surah: 2, from: 5, to: 5, repeat: 1, memorise: false });
  // memorising without a passage means the whole surah
  assert.deepEqual(passageFrom('?surah=3&memorize=1&repeat=0', counts), { surah: 3, from: 1, to: 200, repeat: 0, memorise: true });
  // nothing else in the address reaches the reader's settings
  const settings = withPassage({ dataUrl: '/mushaf/data/', surah: 1 }, passageFrom('?surah=2&from=1&to=5&memorize=1&dataUrl=https://x.test/&track=1', counts));
  assert.equal(settings.dataUrl, '/mushaf/data/');
  assert.ok(!('track' in settings));
  assert.deepEqual(settings.memo, { ayahRep: 3, rounds: 1, gap: 'turn', text: 'show', controls: true });
});

t('Arabic counted noun for dollars', () => {
  const table = { 1: 'دولار واحد', 2: 'دولاران', 3: 'دولارات', 10: 'دولارات', 11: 'دولارًا', 40: 'دولارًا', 99: 'دولارًا', 100: 'دولار', 101: 'دولار', 102: 'دولار', 103: 'دولارات', 110: 'دولارات', 111: 'دولارًا', 128: 'دولارًا', 200: 'دولار', 1000: 'دولار' };
  for (const [k, v] of Object.entries(table)) assert.equal(arDollarNoun(Number(k)), v, `n=${k}`);
  for (let i = 1; i <= 1000; i++) assert.ok(arDollarNoun(i).startsWith('دولار'), `n=${i}`);
});

t('price formats per language', () => {
  assert.equal(price('en', 40), '$40');
  assert.equal(price('de', 40), `40${NB}$`);
  assert.equal(price('ar', 128), `١٢٨${NB}$`);
  assert.equal(prices('en').from, `$${PRICE_FACTS.from}`);
  assert.equal(prices('ar').from, '٤٠ دولارًا');
  assert.equal(prices('ar').sym.from, `٤٠${NB}$`);
  assert.equal(prices('fr').n.to, '128');
  assert.ok(PRICE_FACTS.from <= PRICE_FACTS.from60 && PRICE_FACTS.from60 <= PRICE_FACTS.to);
});

t('price tokens in CMS text', () => {
  assert.equal(fillPrices('ar', 'من {{from:number}} إلى {{to}} شهريًا'), 'من ٤٠ إلى ١٢٨ دولارًا شهريًا');
  assert.equal(fillPrices('en', 'From {{ from }} to {{to}}'), 'From $40 to $128');
  assert.equal(fillPrices('it', '{{gold:symbol}}'), `96${NB}$`);
  assert.throws(() => fillPrices('en', '{{cheapest}}'), /Unknown price token/);
});

t('FAQ answers: links, prices, escaping, French spacing', () => {
  assert.equal(faqHtml('de', 'Siehe [Preise](/pricing/).'), 'Siehe <a href="/de/pricing/">Preise</a>.');
  assert.equal(faqHtml('en', 'See [pricing](/pricing/).'), 'See <a href="/pricing/">pricing</a>.');
  assert.equal(faqHtml('en', 'a <b> & [x](https://example.com)'), 'a &lt;b&gt; &amp; <a href="https://example.com" rel="noopener">x</a>');
  assert.equal(faqHtml('fr', 'Combien ? Voir [tarifs](/pricing/) : {{from}}'), `Combien${NB}? Voir <a href="/fr/pricing/">tarifs</a>${NB}: 40${NB}$`);
  assert.throws(() => faqHtml('en', '[x](pricing)'), /must start with \//);
  assert.throws(() => faqGroups('en', { groups: [{ id: 'Bad Id', title: 'x', items: [{ q: 'q', a: 'a' }] }] }), /anchor/);
  assert.throws(() => faqGroups('en', { groups: [{ id: 'a', title: 'x', items: [{ q: 'q', a: '' }] }] }), /missing/);
});

t('French typography is idempotent and French-only', () => {
  assert.equal(typo('fr', '« Bonjour » ? Oui : non !'), `«${NB}Bonjour${NB}»${NB}? Oui${NB}: non${NB}!`);
  assert.equal(typo('fr', typo('fr', 'Pourquoi ?')), `Pourquoi${NB}?`);
  assert.equal(typo('de', 'Warum ?'), 'Warum ?');
  assert.equal(frenchSpacing('Note : https://x.fr/a:b'), `Note${NB}: https://x.fr/a:b`);
});

t('social card path and extraction', () => {
  assert.equal(ogCardPath('/de/pricing/'), '/og/de/pricing.jpg');
  assert.equal(ogCardPath('/quran-recitation-course/'), '/og/quran-recitation-course.jpg');
  const html = `<html lang="en"><h1 class="x">Recite the Qur’an <span class="accent">correctly &amp; well.</span></h1>
    <script type="application/ld+json">{"@context":"https://schema.org","@type":"BreadcrumbList","itemListElement":[{"position":1,"name":"Home"},{"position":2,"name":"Courses"},{"position":3,"name":"Recitation"}]}</script>
    <a href="/contact/#book" data-og-cta="Book free trial">Book 2 free sessions</a></html>`;
  const card = extract(html, '/quran-recitation-course/');
  assert.deepEqual(card.title, [{ text: 'Recite the Qur’an ' }, { text: 'correctly & well.', accent: true }]);
  assert.equal(card.kicker, 'Courses');
  assert.equal(card.cta, 'Book free trial');
  assert.equal(card.url, 'ummahacademy.net/quran-recitation-course');
  const dup = extract('<html lang="en"><h1>Privacy Policy</h1><script type="application/ld+json">{"@type":"BreadcrumbList","itemListElement":[{"name":"Home"},{"name":"Privacy Policy"}]}</script></html>', '/privacy-policy/');
  assert.equal(dup.kicker, undefined, 'a kicker equal to the title is dropped');
});

t('Learning-path editorial cards have complete five-language copy, not synthetic progress', () => {
  assert.deepEqual(Object.keys(LEARNING_PATH).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    const copy = LEARNING_PATH[lang];
    assert.ok(copy.eyebrow && copy.title && copy.intro && copy.level && copy.book);
    assert.equal(copy.steps.length, 3);
    for (const [number, title, description] of copy.steps) {
      assert.ok(number && title && description);
      assert.ok(!/[0-9]+%/.test(description), 'editorial journey must not imply recorded progress');
    }
  }
});

t('Next-step navigation has complete copy and localized destinations', () => {
  assert.deepEqual(Object.keys(NEXT_STEPS).sort(), [...LANGS].sort());
  for (const lang of LANGS) {
    const copy = NEXT_STEPS[lang];
    assert.ok(copy.title && copy.lede && copy.eyebrow);
    assert.equal(copy.cards.length, 3);
    for (const card of copy.cards) assert.ok(card.length === 3 && card.every((s) => s.trim().length > 0));
    for (const route of ['/courses/', '/placement-test/', '/contact/#book']) {
      assert.equal(lp(lang, route), `${lang === 'en' ? '' : `/${lang}`}${route}`);
    }
  }
});

t('placement: only quiz questions are scored; self-assessment never moves the percentage', () => {
  for (const lang of LANGS) {
    for (const test of getTests(lang)) {
      const quiz = test.questions.filter((q) => q.kind === 'quiz');
      assert.ok(quiz.length >= 5, `${lang}/${test.key} has ${quiz.length} quiz questions`);
      const right = Object.fromEntries(quiz.map((q) => [q.id, q.answer]));
      const wrong = Object.fromEntries(quiz.map((q) => [q.id, (q.answer + 1) % q.options.length]));
      const selfAll = (v) => Object.fromEntries(test.questions.filter((q) => q.kind === 'self').map((q) => [q.id, v === 'max' ? q.options.length - 1 : 0]));
      // every quiz answer right: 100%, whatever the learner says about themselves
      assert.equal(scoreTest(test.questions, { ...right, ...selfAll(0) }).pct, 1, `${lang}/${test.key} right + low self`);
      assert.equal(scoreTest(test.questions, { ...right, ...selfAll('max') }).pct, 1, `${lang}/${test.key} right + high self`);
      // every quiz answer wrong: 0%, even for someone who rates themselves top
      assert.equal(scoreTest(test.questions, { ...wrong, ...selfAll('max') }).pct, 0, `${lang}/${test.key} wrong + high self`);
      // the denominator is the quiz count (self and info questions are not in it)
      assert.equal(scoreTest(test.questions, right).asked, quiz.length);
    }
  }
});

t('placement: a high self-rating is never reported as a strength; a low one adds a focus area', () => {
  const test = getTests('en').find((x) => x.key === 'quran');
  const self = test.questions.find((q) => q.kind === 'self');
  const top = scoreTest(test.questions, { [self.id]: self.options.length - 1 });
  assert.ok(!top.strengths.includes(self.skill), 'self-rated skill must not be listed as a verified strength');
  assert.ok(!top.focus.includes(self.skill), 'a confident self-rating adds no focus area');
  const low = scoreTest(test.questions, { [self.id]: 0 });
  assert.ok(low.focus.includes(self.skill), 'a low self-rating is a focus area');
  assert.equal(low.pct, 0);
});

t('placement: all five languages share the same questions, kinds and answer keys', () => {
  // Questions written for Arabic readers rather than translated from English (the English item asks for a
  // translation of an Arabic sentence, which is pointless for an Arabic speaker), so their key may differ.
  const AUTHORED_FOR_AR = new Set(['ar/arabic/a3']);
  const en = getTests('en');
  for (const lang of LANGS) {
    const other = getTests(lang);
    assert.deepEqual(other.map((x) => x.key), en.map((x) => x.key), lang);
    for (const [i, test] of other.entries()) {
      assert.deepEqual(test.questions.map((q) => [q.id, q.kind, q.options.length]), en[i].questions.map((q) => [q.id, q.kind, q.options.length]), `${lang}/${test.key} structure`);
      for (const [j, q] of test.questions.entries()) {
        const id = `${lang}/${test.key}/${q.id}`;
        if (AUTHORED_FOR_AR.has(id)) continue;
        assert.equal(q.answer, en[i].questions[j].answer, `answer key drifted from English: ${id}`);
      }
    }
  }
});

t('WhatsApp number check: plausible numbers pass in clean +E.164 form, nonsense fails', () => {
  const ok = (raw, dial, e164) => assert.deepEqual(checkPhone(raw, dial), { ok: true, e164 }, `${raw} / ${dial}`);
  const no = (raw, dial) => assert.equal(checkPhone(raw, dial).ok, false, `${raw} / ${dial} should be rejected`);
  // one UAE number, every way people type it
  for (const raw of ['+971 50 276 0242', '00971502760242', '050 276 0242', '971502760242', '(50) 276-0242', '+971-50-2760242']) ok(raw, '+971', '+971502760242');
  ok('01012345678', '+20', '+201012345678'); // Egypt, leading 0 dropped
  ok('٠١٠١٢٣٤٥٦٧٨', '+20', '+2010123456' + '78'); // Arabic-Indic digits
  ok('+44 7911 123456', '+971', '+447911123456'); // a UK number typed by someone whose country says UAE
  ok('415 555 2671', '+1', '+14155552671');
  ok('+49 151 23456789', '+', '+4915123456789'); // country "Other", code typed
  no('', '+971');
  no('12345', '+971'); // too short
  no('+1234567', '+971'); // 7 digits with the code
  no('00000000', '+971'); // junk
  no('11111111', '+20');
  no('+971 50 276 0242 99999', '+971'); // 17 digits: over the E.164 limit
  no('call me', '+971'); // letters
  no('0501234567', '+'); // country "Other" and no code: cannot guess
});

console.log(`✓ ${n} unit test groups passed`);
