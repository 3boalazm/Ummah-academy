/**
 * /tajweed-mushaf/ — puts a passage from the address into the reader's settings, keeps the passage
 * form consistent, then loads the reader (the plugin's own script, unminified).
 */
import readerUrl from '@/vendor/tajweed-mushaf/reader.js?url';
import { num, type Lang } from '@/i18n';
import { passageFrom, withPassage } from './mushaf-passage';

export function initMushaf() {
  const reader = document.querySelector<HTMLElement>('[data-tajweed-mushaf]');
  const form = document.querySelector<HTMLFormElement>('[data-mushaf-form]');
  if (!reader || !form) return;

  const lang = document.documentElement.lang as Lang;
  const field = <T extends HTMLElement>(name: string) => form.elements.namedItem(name) as unknown as T;
  const surah = field<HTMLSelectElement>('surah');
  const from = field<HTMLInputElement>('from');
  const to = field<HTMLInputElement>('to');
  const repeat = field<HTMLSelectElement>('repeat');
  const memorise = field<HTMLInputElement>('memorize');
  const counts = Array.from(surah.options, (o) => Number(o.dataset.ayahs));

  /** The two ayah numbers stay inside the chosen surah, and in order. */
  const fit = () => {
    const max = counts[surah.selectedIndex];
    from.max = to.max = String(max);
    if (Number(from.value) > max) from.value = String(max);
    if (Number(to.value) > max) to.value = String(max);
    if (Number(to.value) < Number(from.value)) to.value = from.value;
  };
  surah.addEventListener('change', () => {
    from.value = '1';
    to.value = String(Math.min(counts[surah.selectedIndex], 7));
    fit();
  });
  from.addEventListener('change', fit);

  const passage = passageFrom(location.search, counts);
  if (passage) {
    reader.dataset.tajweedMushaf = JSON.stringify(withPassage(JSON.parse(reader.dataset.tajweedMushaf ?? '{}'), passage));
    surah.value = String(passage.surah);
    if (passage.from) {
      from.value = String(passage.from);
      to.value = String(passage.to);
      memorise.checked = passage.memorise;
      if ([...repeat.options].some((o) => o.value === String(passage.repeat))) repeat.value = String(passage.repeat);
      announce(surah.selectedOptions[0].dataset.name ?? '', passage.from, passage.to ?? passage.from, lang);
    }
  }
  fit();

  const script = document.createElement('script');
  script.src = readerUrl;
  document.body.append(script);
}

/** Says which passage is open, with a button that copies its link. */
function announce(surah: string, from: number, to: number, lang: Lang) {
  const box = document.querySelector<HTMLElement>('[data-mushaf-now]');
  if (!box) return;
  const text = box.querySelector<HTMLElement>('[data-mushaf-now-text]')!;
  const status = box.querySelector<HTMLElement>('[data-mushaf-copied]')!;
  text.textContent = (text.dataset.template ?? '').replace('{surah}', surah).replace('{from}', num(lang, from)).replace('{to}', num(lang, to));
  box.hidden = false;
  box.querySelector('[data-mushaf-copy]')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      status.textContent = status.dataset.done ?? '';
    } catch {
      status.textContent = status.dataset.failed ?? '';
    }
  });
}
