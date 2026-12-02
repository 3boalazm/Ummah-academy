/**
 * Scoring for the placement test, kept free of any DOM so it can be unit-tested (scripts/test-units.mjs).
 *
 * Only `quiz` questions are scored: they have one right answer. `self` questions ("how would you
 * describe your reading today?") are the learner's own opinion, so they must not move the percentage or
 * the level; they steer the recommendation (see recommend() in src/scripts/placement.ts) and, when the
 * learner rates themselves low, add a focus area. `info` questions are never scored.
 */
import type { Question } from './placement';

export interface Scored {
  /** quiz questions asked / answered correctly */
  asked: number;
  correct: number;
  /** correct / asked, 0–1 (0 when the track has no quiz questions) */
  pct: number;
  /** skills the learner demonstrated (quiz answered correctly) */
  strengths: string[];
  /** quiz skills missed, plus self-rated skills the learner placed in the lower half */
  focus: string[];
}

/** A self rating at or above this share of the options counts as "confident" (no focus area added). */
export const SELF_CONFIDENT = 0.66;

export function scoreTest(questions: Question[], answers: Record<string, number>): Scored {
  const strengths: string[] = [];
  const focus: string[] = [];
  let asked = 0;
  let correct = 0;
  for (const q of questions) {
    const a = answers[q.id];
    if (q.kind === 'quiz') {
      asked += 1;
      if (a === q.answer) {
        correct += 1;
        strengths.push(q.skill);
      } else focus.push(q.skill);
    } else if (q.kind === 'self') {
      const share = (a ?? 0) / Math.max(1, q.options.length - 1);
      if (share < SELF_CONFIDENT) focus.push(q.skill);
    }
  }
  return { asked, correct, pct: asked ? correct / asked : 0, strengths, focus };
}
