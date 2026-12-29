/**
 * The file a paid run keeps its answers in as it goes (`--keep`): one line of
 * JSON an answer, written the moment it is graded. A run that stops, at its
 * dollar cap, in an outage or because the window was closed, is carried on
 * by the same command, and nothing already answered is paid for twice.
 *
 * What a line holds of a held-out question is what `HeldOutResult` holds:
 * whether it was right, and nothing to tell which question it was or why.
 */
import {
  appendFileSync,
  existsSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import type { KeptAnswer } from './run';

export interface KeptFile {
  answers: KeptAnswer[];
  keep: (answer: KeptAnswer) => void;
}

export function openKeptFile(file: string): KeptFile {
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  // A run killed partway through a write leaves half a line at the end. It
  // comes out, so the next answer starts a line of its own.
  const whole = text.slice(0, text.lastIndexOf('\n') + 1);
  if (whole !== text) writeFileSync(file, whole);
  return {
    answers: whole
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line) as KeptAnswer),
    keep: (answer) => appendFileSync(file, `${JSON.stringify(answer)}\n`),
  };
}
