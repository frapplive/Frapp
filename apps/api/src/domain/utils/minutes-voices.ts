import { isNumberedSpeaker, transcriptTurns } from '@repo/validation';
import {
  lineAt,
  placesOf,
  type MinutesRosterMember,
  type MinutesSource,
} from './minutes-sources';

/**
 * Whose voice a recording's "Speaker 4" is, worked out from what that one
 * recording says, so an action item said as "I'll get the lock" can belong
 * to the person who said it.
 *
 * In a recorded meeting most promises are made in the first person, and the
 * owner's check (`ownerNamedIn`) needs a line that names someone, so nearly
 * every task reached the officer with nobody on it. The name is usually in
 * the recording all the same: someone says "Caleb here", or the chair says
 * "Caleb, house" and Speaker 4 answers.
 *
 * The model only claims who a speaker is. The claim stands when the
 * transcript bears it out, and nothing is kept: the names live for one draft
 * and are written nowhere, because Frapp keeps nothing about a voice from
 * one meeting to the next (`spec/behavior/meetings.md` § Voices).
 */

/** Who the model says a speaker label is. */
export interface VoiceClaim {
  speaker: string;
  /** The member's full name as the roster has it. */
  member: string;
}

/** Saying your own name settles more than being answered to. */
const INTRODUCED = 3;
const ANSWERED = 1;
const SIGNED_ON = 1;
/** Speaking of that member as someone else, against either. */
const SPOKE_OF = -1;

/** Words that open a turn before the name of whoever it calls on. */
const OPENERS =
  '(?:(?:ok|okay|alright|all right|so|and|hey|cool|perfect|great|yeah|yes|right|now|then|next|well)[\\s,]+)*';

/** The label of the turn a position falls in, lowercased; null when it has none. */
function labelAt(source: MinutesSource, position: number): string | null {
  const [turn] = transcriptTurns(lineAt(source.text, position));
  return keyOf(turn?.speaker);
}

function keyOf(label: string | null | undefined): string | null {
  const key = label?.trim().toLowerCase();
  return key ? key : null;
}

/**
 * The names a member is called by that no other member shares: their full,
 * first and last name. Never an office: "the treasurer" in a transcript is
 * as often someone else talking about the treasurer.
 */
function callNames(
  member: MinutesRosterMember,
  roster: readonly MinutesRosterMember[],
): string[] {
  const namesOf = (of: MinutesRosterMember) => {
    const words = of.name.trim().split(/\s+/).filter(Boolean);
    return [
      ...new Set([words.join(' '), words[0], words[words.length - 1]]),
    ].filter((name) => (name ?? '').length >= 2);
  };
  return namesOf(member).filter(
    (name) =>
      roster.filter((other) =>
        namesOf(other).some(
          (theirs) => theirs.toLowerCase() === name.toLowerCase(),
        ),
      ).length === 1,
  );
}

function anyOf(names: readonly string[]): string {
  return `(?:${names
    .map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')})`;
}

/** "Caleb here", "this is Caleb.", "I'm Caleb", "my name is Caleb". */
function introduces(text: string, names: readonly string[]): boolean {
  const name = `${anyOf(names)}(?![\\p{L}\\p{N}'’-])`;
  return new RegExp(
    `(?<![\\p{L}\\p{N}])(?:${name}\\s+here(?![\\p{L}\\p{N}])|(?:[Tt]his is|[Ii]t['’]s me|I['’]m|I am|[Mm]y name(?:['’]s| is)),?\\s+${name}(?=\\s*(?:[.,!?]|$)))`,
    'u',
  ).test(text);
}

/**
 * "Yeah, Luis. The TV in the basement is dead. ...": a name on its own that
 * opens a turn which then goes on. It weighs no more than answering to a
 * name, since a chair opens a turn the same way ("Dante. Formal.").
 */
function signsOn(text: string, names: readonly string[]): boolean {
  const opens = new RegExp(`^${OPENERS}${anyOf(names)}\\.\\s`, 'iu');
  return opens.test(text) && !callsOn(text, names);
}

/**
 * Whether a turn ends by calling on this member: "Caleb, house.", "Okay
 * Caleb?", "When can he come back, Caleb?". Only its last two sentences, and
 * never a thank you, which is said to the person who just spoke.
 */
function callsOn(text: string, names: readonly string[]): boolean {
  const name = anyOf(names);
  const opens = new RegExp(`^${OPENERS}${name}\\s*(?:[,.?!]|$)`, 'iu');
  const closes = new RegExp(`,\\s*${name}\\s*[.?!]*$`, 'iu');
  return lastSentences(text).some(
    (sentence) =>
      !/^\W*thank/i.test(sentence) &&
      (opens.test(sentence) || closes.test(sentence)),
  );
}

function lastSentences(text: string): string[] {
  const sentences = text.match(/[^.?!]+(?:[.?!]+|$)/g) ?? [];
  return sentences
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence))
    .slice(-2);
}

/** Every speaker of these recordings whose member is settled. */
export type MinutesVoices = ReadonlyMap<string, string>;

function voiceKey(source: MinutesSource, label: string): string {
  return `${source.id}\u0000${label}`;
}

/**
 * The speakers whose claimed member the transcript bears out. A claim
 * stands when that speaker introduced themselves by a name no other member
 * has, or was called on by it and spoke next; and when nothing says
 * otherwise as strongly: another member's name on the same speaker, or the
 * same member's name on another speaker. A transcript that already names its
 * speakers ("Caleb Ruiz: ...") needs no claim.
 */
export function voicesOf(
  claims: readonly VoiceClaim[],
  sources: readonly MinutesSource[],
  roster: readonly MinutesRosterMember[],
): MinutesVoices {
  const voices = new Map<string, string>();
  const called = roster
    .map((member) => ({ member, names: callNames(member, roster) }))
    .filter(({ names }) => names.length > 0);
  for (const source of sources) {
    if (source.kind !== 'recording') continue;
    const turns = transcriptTurns(source.text);
    const scores = new Map<string, Map<string, number>>();
    const add = (label: string, userId: string, points: number) => {
      const row = scores.get(label) ?? new Map<string, number>();
      row.set(userId, (row.get(userId) ?? 0) + points);
      scores.set(label, row);
    };
    turns.forEach((turn, index) => {
      const label = keyOf(turn.speaker);
      const next = keyOf(turns[index + 1]?.speaker);
      for (const { member, names } of called) {
        if (label && introduces(turn.text, names)) {
          add(label, member.userId, INTRODUCED);
        } else if (label && signsOn(turn.text, names)) {
          add(label, member.userId, SIGNED_ON);
        } else if (
          label &&
          new RegExp(
            `(?<![\\p{L}\\p{N}])${anyOf(names)}(?![\\p{L}\\p{N}])`,
            'u',
          ).test(turn.text)
        ) {
          add(label, member.userId, SPOKE_OF);
        }
        if (next && next !== label && callsOn(turn.text, names)) {
          add(next, member.userId, ANSWERED);
        }
      }
    });
    const scoreOf = (label: string, userId: string) =>
      scores.get(label)?.get(userId) ?? 0;
    const labels = new Set(
      turns.flatMap((turn) => {
        const label = keyOf(turn.speaker);
        return label ? [label] : [];
      }),
    );
    for (const label of labels) {
      if (!isNumberedSpeaker(label)) {
        // Named by the transcript itself.
        const named = called.filter(({ names }) =>
          names.some((name) => name.toLowerCase() === label),
        );
        if (named.length === 1) {
          voices.set(voiceKey(source, label), named[0].member.userId);
        }
        continue;
      }
      const claimed = new Set(
        claims
          .filter((claim) => keyOf(claim.speaker) === label)
          .flatMap((claim) => {
            const wanted = claim.member.trim().toLowerCase();
            const matches = roster.filter(
              (member) => member.name.trim().toLowerCase() === wanted,
            );
            return matches.length === 1 ? [matches[0].userId] : [];
          }),
      );
      if (claimed.size !== 1) continue;
      const [userId] = claimed;
      const score = scoreOf(label, userId);
      const contested =
        roster.some(
          (other) =>
            other.userId !== userId && scoreOf(label, other.userId) >= score,
        ) ||
        [...labels].some(
          (other) => other !== label && scoreOf(other, userId) >= score,
        );
      if (score > 0 && !contested) {
        voices.set(voiceKey(source, label), userId);
      }
    }
  }
  return voices;
}

/**
 * The member who said these words, when they stand in a recording under one
 * settled speaker; null when they are somewhere else, or two speakers said
 * them.
 */
export function saidBy(
  quote: string,
  sources: readonly MinutesSource[],
  voices: MinutesVoices,
): string | null {
  const said = new Set(
    placesOf(quote, sources).map((place) => {
      const label =
        place.source.kind === 'recording'
          ? labelAt(place.source, place.start)
          : null;
      return label ? (voices.get(voiceKey(place.source, label)) ?? null) : null;
    }),
  );
  if (said.size !== 1) return null;
  return [...said][0];
}

/**
 * Whether the words take something on for the person saying them: "I'll get
 * the lock", "I can do that", "yeah, I got it", "on it". Two people named
 * together ("Marcus and I will") name no one owner.
 */
const TAKES_IT_ON =
  /\b(?:I['’]ll|I will|I can|I could|I['’]d be|I['’]m (?:going to|gonna|on it|happy to)|I got (?:it|that|this|you)|I['’]ve got (?:it|that|this|you)|I have to|I need to|I should|I was going to|let me|leave it (?:to|with) me|put me down|on it)\b/i;
const WITH_ANOTHER =
  /(?<!\p{L})(?:\p{Lu}\p{L}+ and I(?!['’\p{L}])|[Mm]e and|and me(?!\p{L}))/u;

export function takesItOn(quote: string): boolean {
  return TAKES_IT_ON.test(quote) && !WITH_ANOTHER.test(quote);
}
