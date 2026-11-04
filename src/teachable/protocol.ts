/**
 * @license
 * Copyright 2026 Raspberry Pi Foundation
 * SPDX-License-Identifier: Apache-2.0
 */

// The Teachable Machine request, version 1 (see src/transport/requests.ts
// for how requests travel, and docs/block-reference.md for the blocks).
//
// The program prints      \x1e?tm <n>
// The IDE answers         <n> <confidence> <label>\n
//
// <n> counts the program's questions (1, 2, 3 …). The program keeps
// reading until it gets the answer to its latest question, so an answer
// that arrives too late (after the program stopped waiting) is skipped
// instead of being taken for the next one.
//
// <confidence> is a whole number from 0 to 100: how sure the model is, in
// percent, about its most likely label. <label> is that label's name, as
// typed in Teachable Machine, and may contain spaces. When there is no
// prediction (no model loaded, the camera off, or the last prediction more
// than a second old) the confidence is 0 and the label is empty. A real
// label is never empty, so the program can always tell "nothing seen" apart.

/** A prediction older than this is not given to the program: the camera has stopped or the tab is hidden. */
export const FRESH_MS = 1000;

export interface Prediction {
  /** The most likely label. */
  label: string;
  /** How likely it is, 0 to 100, rounded. */
  confidence: number;
  /** Every label with its confidence, in the model's order, for the IDE's preview. */
  scores: { label: string; confidence: number }[];
  /** When it was made, from performance.now(). */
  at: number;
}

/** The question number in a Teachable Machine request, or null if `request` is not one. */
export function teachableQuestion(request: string): number | null {
  const m = /^tm (\d{1,9})$/.exec(request);
  return m ? Number(m[1]) : null;
}

/**
 * Remove characters that would break the answer line or reach the Pico as
 * keys: a newline would end the line early and Ctrl-C would stop the program.
 */
export function cleanLabel(label: string): string {
  return label.replace(/[\x00-\x1f\x7f]/g, ' ');
}

/** The answer line, without its \n, to question `n` for a prediction or none. */
export function teachableAnswer(n: number, prediction: Prediction | null, now: number): string {
  if (!prediction || now - prediction.at > FRESH_MS || !prediction.label) return `${n} 0 `;
  const confidence = Math.max(0, Math.min(100, Math.round(prediction.confidence)));
  return `${n} ${confidence} ${cleanLabel(prediction.label)}`;
}

/** The most likely label from a model's scores (0 to 1 each, in label order). */
export function topPrediction(labels: string[], values: ArrayLike<number>, at: number): Prediction {
  const scores = labels.map((label, i) => ({ label, confidence: Math.round((values[i] ?? 0) * 100) }));
  let best = 0;
  for (let i = 1; i < labels.length; i++) if ((values[i] ?? 0) > (values[best] ?? 0)) best = i;
  return { label: labels[best] ?? '', confidence: Math.round((values[best] ?? 0) * 100), scores, at };
}
