/**
 * Booking wizard controller.
 * - 2 steps (who & what → name + WhatsApp) with per-step validation, focus management and progress;
 *   days / time / teacher / e-mail / note are optional and live in a <details> on step 2
 * - Prefill from ?course= ?teacher= ?plan= ?level= ?learner=; a picked ?plan= is shown as a chip
 * - Timezone detection → country guess → WhatsApp placeholder dial code. The country is NOT a required
 *   field: it is guessed from the timezone, corrected from the dial code the visitor types, and shown as
 *   a line with a "change" link (the select only opens if the guess failed or the visitor wants it)
 * - Sends the request to the academy (e-mail script and/or portal intake, see requests.ts) with first-touch attribution
 * - Honest hand-off on /thank-you/ (received vs. "send on WhatsApp")
 */
import { track } from './analytics';
import { getAttribution } from './attribution';
import { receivers, sendRequest } from './requests';
import { checkPhone } from '@/data/phone';

export const LEAD_KEY = 'ua:lead';

/** Short reference the family can quote ("UA-7K3QX"): no 0/O or 1/I/L, so it survives being read out loud. */
const REF_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeReference(): string {
  const bytes = new Uint8Array(5);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return 'UA-' + Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join('');
}

interface I18n {
  lang: string;
  thankYou: string;
  eFirst: string;
  eWa: string;
  eCountry: string;
  eLearner: string;
  eCourse: string;
  step: string[];
  sending: string;
  courseLabels: Record<string, string>;
  countries: { v: string; d: string; tz: string[] }[];
  /** WhatsApp message templates ({v} = value); `language` is a closing line for the team */
  msg: Record<'hello' | 'name' | 'learner' | 'childAge' | 'course' | 'level' | 'plan' | 'teacher' | 'country' | 'tz' | 'schedule' | 'pref' | 'female' | 'male' | 'notes' | 'ref' | 'language', string>;
}

type Lead = Record<string, string>;

const fill = (tpl: string, v: string) => tpl.replace('{v}', v);

/** The message the family sends on WhatsApp — in their language; the country stays in English for the team. */
function message(l: Lead, i: I18n): string {
  const m = i.msg;
  const course = i.courseLabels[l.course] ?? l.course;
  return [
    m.hello,
    '',
    fill(m.name, l.firstName),
    fill(m.learner, l.learnerLabel || l.learner) + (l.childAge ? fill(m.childAge, l.childAge) : ''),
    fill(m.course, course) + (l.level ? fill(m.level, l.level) : ''),
    l.plan ? fill(m.plan, l.plan) : '',
    l.teacher ? fill(m.teacher, l.teacher) : '',
    // the country is guessed and may be unknown; the timezone line then stands alone (without its "·" lead)
    [l.country ? fill(m.country, l.country) : '', l.timezone ? fill(m.tz, l.timezone).replace(/^\s*·\s*/, '') : ''].filter(Boolean).join(' · '),
    fill(m.schedule, `${l.daysLabel || l.days} · ${l.timeLabel || l.time}`),
    l.teacherGender && l.teacherGender !== 'No preference' ? fill(m.pref, l.teacherGender === 'Female teacher' ? m.female : m.male) : '',
    l.notes ? fill(m.notes, l.notes) : '',
    l.reference ? fill(m.ref, l.reference) : '',
    m.language,
  ]
    .filter((x, idx) => x !== '' || idx === 1)
    .join('\n');
}

export function initBooking(): void {
  const form = document.querySelector<HTMLFormElement>('[data-booking]');
  const i18nEl = document.getElementById('booking-i18n');
  if (!form || !i18nEl) return;
  const i18n = JSON.parse(i18nEl.textContent || '{}') as I18n;
  const steps = Array.from(form.querySelectorAll<HTMLFieldSetElement>('[data-bstep]'));
  const label = form.querySelector<HTMLElement>('[data-step-label]');
  const bar = form.querySelector<HTMLElement>('[data-step-bar]');
  let current = 0;
  let started = false;

  const field = (name: string) => form.elements.namedItem(name) as HTMLInputElement | HTMLSelectElement | RadioNodeList | null;
  const value = (name: string) => {
    const el = field(name);
    if (!el) return '';
    return 'value' in el ? String(el.value || '') : '';
  };

  const show = (idx: number, focus = true) => {
    current = idx;
    steps.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    if (label) label.textContent = i18n.step[idx];
    if (bar) bar.style.width = `${((idx + 1) / steps.length) * 100}%`;
    if (focus) {
      steps[idx].querySelector<HTMLElement>('legend')?.focus({ preventScroll: true });
      const top = form.getBoundingClientRect().top + window.scrollY - 110;
      // smooth unless the visitor asked for reduced motion
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (window.scrollY > top) window.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
    }
  };

  /* Prefill */
  const params = new URLSearchParams(location.search);
  const setRadio = (name: string, v: string | null) => {
    if (!v) return;
    const input = form.querySelector<HTMLInputElement>(`input[name="${name}"][value="${CSS.escape(v)}"]`);
    if (input) input.checked = true;
  };
  setRadio('course', params.get('course'));
  setRadio('learner', params.get('learner'));
  (['teacher', 'plan', 'level'] as const).forEach((k) => {
    const v = params.get(k);
    const el = form.querySelector<HTMLInputElement>(`input[type=hidden][name="${k}"]`);
    if (v && el) el.value = v.slice(0, 80);
  });
  if (params.get('course') === 'Ummah Cubs (Kids)' && !params.get('learner')) setRadio('learner', 'My child');

  /* Timezone + country guess */
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  const tzInput = form.querySelector<HTMLInputElement>('input[name="timezone"]');
  if (tzInput) tzInput.value = tz;
  const tzOut = form.querySelector('[data-tz]');
  if (tzOut) tzOut.textContent = tz || '—';
  const country = form.querySelector<HTMLSelectElement>('select[name="country"]');
  const wa = form.querySelector<HTMLInputElement>('input[name="whatsapp"]');
  const where = form.querySelector<HTMLElement>('[data-where]');
  const whereName = form.querySelector<HTMLElement>('[data-where-name]');
  const countryField = form.querySelector<HTMLElement>('[data-country-field]');
  const guess = i18n.countries.find((c) => c.tz.includes(tz));
  if (country && guess && !country.value) country.value = guess.v;
  const syncDial = () => {
    const c = i18n.countries.find((x) => x.v === country?.value);
    if (wa && c && c.d !== '+') wa.placeholder = `${c.d} …`;
  };
  /** Known country → a quiet "Country: X · Change" line; unknown → the select, so the visitor can say. */
  const syncWhere = (forceSelect = false) => {
    const known = Boolean(country?.value);
    const open = forceSelect || !known;
    if (whereName && country) whereName.textContent = country.selectedOptions[0]?.textContent?.trim() || '';
    if (where) where.hidden = open;
    if (countryField) countryField.hidden = !open;
  };
  syncDial();
  syncWhere();
  country?.addEventListener('change', () => {
    syncDial();
    syncWhere(true);
  });
  form.querySelector('[data-where-change]')?.addEventListener('click', () => {
    syncWhere(true);
    country?.focus();
  });
  /* A number typed with its country code tells us the country better than the timezone does. */
  const countryFromDial = (typed: string) => {
    const m = typed.trim().replace(/^\s*00/, '+').match(/^\+\s*([\d\s-]{1,12})/);
    if (!m || !country) return;
    const digits = m[1].replace(/\D/g, '');
    for (let len = Math.min(4, digits.length); len >= 1; len--) {
      const dial = `+${digits.slice(0, len)}`;
      const hits = i18n.countries.filter((c) => c.d === dial);
      if (!hits.length) continue;
      // +1 is shared (US, Canada…): keep the guess if it fits, otherwise leave the country alone
      if (hits.some((c) => c.v === country.value)) return;
      if (hits.length === 1) {
        country.value = hits[0].v;
        syncDial();
        syncWhere();
      }
      return;
    }
  };
  wa?.addEventListener('input', () => countryFromDial(wa.value));

  /* The plan the visitor picked on a price card: say so, they should not wonder where it went. */
  const planChip = form.querySelector<HTMLElement>('[data-plan-chip]');
  const planName = form.querySelector<HTMLElement>('[data-plan-name]');
  const planParam = params.get('plan');
  if (planChip && planName && planParam) {
    planName.textContent = planParam.slice(0, 80);
    planChip.hidden = false;
  }

  /* Child age visibility */
  const ageBox = form.querySelector<HTMLElement>('[data-child-age]');
  const syncAge = () => {
    const v = value('learner');
    if (ageBox) ageBox.hidden = !(v === 'My child' || v === 'Me and my child(ren)');
  };
  form.querySelectorAll('input[name="learner"]').forEach((r) => r.addEventListener('change', syncAge));
  syncAge();

  form.addEventListener('input', () => {
    if (!started) {
      started = true;
      track('booking_step', { step: 1, direction: 'start' });
    }
  });

  /* Validation */
  const setInvalid = (el: HTMLInputElement | HTMLSelectElement, bad: boolean) => {
    const f = el.closest('.field');
    f?.toggleAttribute('data-invalid', bad);
    el.setAttribute('aria-invalid', String(bad));
    const err = f?.querySelector<HTMLElement>('.error');
    if (err) {
      if (!err.id) err.id = `${el.id}-err`;
      const ids = new Set((el.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
      bad ? ids.add(err.id) : ids.delete(err.id);
      el.setAttribute('aria-describedby', Array.from(ids).join(' '));
    }
  };

  /**
   * Step 1 marks its errors on the fieldset (the radios are visually hidden behind their
   * labels). A screen reader entering the group has to hear *why* it is invalid, so the
   * group itself carries aria-invalid + aria-describedby pointing at the visible error.
   */
  const setGroupInvalid = (name: 'learner' | 'course', bad: boolean) => {
    const group = steps[0].querySelector<HTMLElement>(`.booking__${name === 'learner' ? 'learners' : 'courses'}`);
    const err = steps[0].querySelector<HTMLElement>(`[data-err="${name}"]`);
    if (!group || !err) return;
    if (!err.id) err.id = `bk-err-${name}`;
    // a valueless aria-invalid="" reads as "false" to assistive tech — always write the value
    if (bad) group.setAttribute('aria-invalid', 'true');
    else group.removeAttribute('aria-invalid');
    const ids = new Set((group.getAttribute('aria-describedby') || '').split(' ').filter(Boolean));
    bad ? ids.add(err.id) : ids.delete(err.id);
    if (ids.size) group.setAttribute('aria-describedby', Array.from(ids).join(' '));
    else group.removeAttribute('aria-describedby');
  };

  const validate = (idx: number): HTMLElement | null => {
    const step = steps[idx];
    if (idx === 0) {
      const noLearner = !value('learner');
      const noCourse = !value('course');
      step.toggleAttribute('data-invalid-learner', noLearner);
      step.toggleAttribute('data-invalid-course', noCourse);
      setGroupInvalid('learner', noLearner);
      setGroupInvalid('course', noCourse);
      if (noLearner) return step.querySelector<HTMLElement>('input[name="learner"]');
      if (noCourse) return step.querySelector<HTMLElement>('input[name="course"]');
      return null;
    }
    if (idx === 1) {
      let first: HTMLElement | null = null;
      const fn = form.querySelector<HTMLInputElement>('#bk-first')!;
      const badName = !fn.value.trim();
      setInvalid(fn, badName);
      if (badName) first = first ?? fn;
      const c = form.querySelector<HTMLSelectElement>('#bk-country')!;
      const w = form.querySelector<HTMLInputElement>('#bk-wa')!;
      // plausible number for the (guessed or chosen) country, in international form (see src/data/phone.ts)
      const badW = !checkPhone(w.value, i18n.countries.find((x) => x.v === c.value)?.d ?? '').ok;
      setInvalid(w, badW);
      // a local-style number with no country to complete it: open the country select so the visitor can say
      if (badW && !c.value) syncWhere(true);
      if (badW) first = first ?? w;
      return first;
    }
    return null;
  };

  form.querySelectorAll<HTMLButtonElement>('[data-next]').forEach((b) =>
    b.addEventListener('click', () => {
      const bad = validate(current);
      if (bad) {
        bad.focus();
        track('booking_error', { step: current + 1 });
        return;
      }
      track('booking_step', { step: current + 2, direction: 'next' });
      show(Math.min(current + 1, steps.length - 1));
    })
  );
  form.querySelectorAll<HTMLButtonElement>('[data-back]').forEach((b) =>
    b.addEventListener('click', () => {
      track('booking_step', { step: current, direction: 'back' });
      show(Math.max(current - 1, 0));
    })
  );
  form.querySelectorAll('input[name="learner"], input[name="course"]').forEach((r) =>
    r.addEventListener('change', () => {
      const name = r.getAttribute('name') as 'learner' | 'course';
      steps[0].removeAttribute(name === 'learner' ? 'data-invalid-learner' : 'data-invalid-course');
      setGroupInvalid(name, false);
    })
  );
  form.querySelectorAll<HTMLInputElement | HTMLSelectElement>('#bk-first, #bk-country, #bk-wa').forEach((el) =>
    el.addEventListener('input', () => {
      if (el.closest('.field')?.hasAttribute('data-invalid')) validate(1);
    })
  );

  /* Enter key on step 1/2 advances instead of submitting */
  form.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && current < steps.length - 1 && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
      e.preventDefault();
      steps[current].querySelector<HTMLButtonElement>('[data-next]')?.click();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    for (let i = 0; i < steps.length; i++) {
      const bad = validate(i);
      if (bad) {
        show(i);
        bad.focus();
        return;
      }
    }
    const data = Object.fromEntries(new FormData(form).entries()) as Lead;
    // Non-English messages use the visible (translated) labels; English keeps the canonical values.
    if (i18n.lang !== 'en') {
      const labelOf = (name: string, sel: string) =>
        form.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.closest('label')?.querySelector(sel)?.firstChild?.textContent?.trim() || '';
      data.learnerLabel = labelOf('learner', '.choice__box span');
      data.daysLabel = labelOf('days', 'span');
      data.timeLabel = labelOf('time', 'span');
    }
    data.source = location.pathname;
    // the language we should answer in (portal and e-mail already show `lang`); the page's own language stays in `source` and payload.pageLang
    data.lang = (data.prefLang || i18n.lang);
    // the number in clean +E.164 form for the team; the family's own typing stays in `whatsapp`
    data.whatsappE164 = checkPhone(data.whatsapp, i18n.countries.find((x) => x.v === data.country)?.d ?? '').e164 ?? '';
    data.reference = makeReference();
    const btn = form.querySelector<HTMLButtonElement>('button[type=submit]');
    if (btn) {
      btn.disabled = true;
      btn.textContent = i18n.sending;
    }

    let received = false;
    const urls = receivers(form);
    if (urls.length) {
      // `kind` routes the lead (portal: the trial tab of "طلبات الموقع") and
      // `submissionId` keeps retries idempotent on both receivers.
      const submissionId = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`);
      received = await sendRequest(urls, {
        ...data,
        kind: 'trial',
        submissionId,
        name: data.firstName,
        phone: data.whatsappE164 || data.whatsapp,
        whatsapp: data.whatsapp,
        learner: data.learnerLabel || data.learner,
        message: data.notes,
        payload: {
          plan: data.plan,
          teacher: data.teacher,
          teacherGender: data.teacherGender,
          days: data.daysLabel || data.days,
          time: data.timeLabel || data.time,
          childAge: data.childAge,
          country: data.country,
          timezone: data.timezone,
          reference: data.reference,
          whatsappE164: data.whatsappE164,
          prefLang: data.prefLang,
          pageLang: i18n.lang,
        },
        attribution: getAttribution(),
        submitted_at: new Date().toISOString(),
      });
    }
    track('booking_submit', { course: data.course, learner: data.learner, received });
    sessionStorage.setItem(LEAD_KEY, JSON.stringify({ firstName: data.firstName, received, reference: data.reference, message: message(data, i18n) }));
    location.href = i18n.thankYou;
  });

  /* Deep link straight to step 3 if everything for step 1 is prefilled? Keep step 1 visible for confirmation. */
  show(0, false);
}
