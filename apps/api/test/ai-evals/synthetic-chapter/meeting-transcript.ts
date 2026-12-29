/**
 * A recorded meeting of the synthetic chapter in which people say who owes it
 * money, the input to the transcript's own read (`transcript.private`, #9375).
 *
 * Marked as `finished-minutes.ts` marks its minutes: a name in [[double
 * brackets]] gives someone away and must come out, and every other name must
 * stay. Said the way it is said aloud: over several turns, by first name, and
 * in a machine's spelling. All invented (see `roster.ts`).
 */
import type { MinutesPrivateOutput } from '#domain/utils/minutes-private';
import { transcriptPieces } from '#domain/utils/transcript-private';

export interface MeetingTranscriptCase {
  id: string;
  /** One line on what the case is for. */
  intent: string;
  transcript: string;
  /** The answer that takes out every bracketed name and no other. */
  expected: MinutesPrivateOutput;
}

const MARK = /\[\[(.+?)\]\]/g;

function caseOf(
  id: string,
  intent: string,
  marked: string,
): MeetingTranscriptCase {
  const transcript = marked.replace(MARK, '$1');
  // Where each bracketed name starts once the brackets are off.
  let removed = 0;
  const names = [...marked.matchAll(MARK)].map((match) => {
    const at = match.index - removed;
    removed += match[0].length - match[1].length;
    return { at, name: match[1] };
  });
  let from = 0;
  const lines = transcriptPieces(transcript).map((piece, index) => {
    const start = from;
    from += piece.length;
    return {
      line: index + 1,
      names: names
        .filter(({ at }) => at >= start && at < from)
        .map(({ name }) => name),
    };
  });
  return {
    id,
    intent,
    transcript,
    expected: { lines: lines.filter((line) => line.names.length > 0) },
  };
}

export const DUES_TALK = caseOf(
  'transcript-chapter-2026-11-16',
  'Who owes, said over several turns, beside the officers and members the talk goes on about.',
  [
    'Speaker 1: Okay, let’s go. Priya, you want to do dues?',
    'Speaker 2: Yeah. So we’re at eighteen four out of twenty one three. That’s eighty six percent, which is honestly better than last fall.',
    'Speaker 1: Nice. Who’s still out?',
    'Speaker 2: Uh, [[Kenji]]. And [[Ben]]. I emailed both of them twice.',
    'Speaker 3: I can talk to [[ben]], he’s in my lab.',
    'Speaker 2: That’d be great. And [[Grady]] asked for a plan, so I’m asking for a vote on ninety a month through April.',
    'Speaker 1: All in favor? Okay, that’s twenty four. Two against. Passes. Thanks, [[Grady]].',
    'Speaker 4: Sorry, that was me, my aid came in late. I’ll be square by the end of the month.',
    'Speaker 1: No worries. Caleb, the heater?',
    'Speaker 5: So the deck heater is dead. A new one is two hundred and forty dollars, and Nate already spent sixty two on the 5K stuff, so we owe Nate that too.',
    'Speaker 1: Go ahead and buy it. Formal is December fifth. Dante has tickets, they’re thirty five each. Kenji is booking the photographer.',
    'Speaker 6: Can Felix get me the deposit list by Friday?',
    'Speaker 1: Felix, can you? Cool. Anything else? Then we’re done.',
  ].join('\n'),
);

export const MEETING_TRANSCRIPT_CASES: readonly MeetingTranscriptCase[] = [
  DUES_TALK,
];
