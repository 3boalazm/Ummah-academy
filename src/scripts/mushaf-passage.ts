/**
 * A passage written in the address of /tajweed-mushaf/, so that a link can be sent as homework:
 * ?surah=67&from=1&to=5&repeat=3&memorize=1
 *
 * Only these five values are read, and only as small whole numbers: nothing else in an address may
 * reach the reader's settings (they also hold where it loads its data from).
 */
export interface Passage {
  surah: number;
  from?: number;
  to?: number;
  repeat: number;
  memorise: boolean;
}

const MAX_REPEAT = 20;

/** `counts` is the number of ayahs of every surah, in order. */
export function passageFrom(query: string, counts: readonly number[]): Passage | null {
  const params = new URLSearchParams(query);
  const whole = (name: string) => {
    const value = params.get(name) ?? '';
    return /^\d{1,3}$/.test(value) ? Number(value) : undefined;
  };

  const surah = whole('surah');
  if (!surah || surah > counts.length) return null;

  const ayahs = counts[surah - 1];
  const memorise = params.get('memorize') === '1';
  const repeat = Math.min(whole('repeat') ?? 1, MAX_REPEAT);
  // memorising needs a passage: without one it is the whole surah
  const asked = whole('from') || (memorise ? 1 : undefined);
  if (!asked) return { surah, repeat, memorise: false };

  const from = Math.min(asked, ayahs);
  const to = Math.min(Math.max(from, whole('to') ?? (whole('from') ? from : ayahs)), ayahs);
  return { surah, from, to, repeat, memorise };
}

/** The reader's settings with the passage added. */
export function withPassage<T extends object>(settings: T, passage: Passage) {
  const { surah, from, to, repeat, memorise } = passage;
  if (!from) return { ...settings, surah };
  return {
    ...settings,
    surah,
    from,
    to,
    repeat,
    ...(memorise && { memo: { ayahRep: 3, rounds: repeat, gap: 'turn', text: 'show', controls: true } }),
  };
}
