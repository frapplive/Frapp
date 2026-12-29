import {
  escapeRegExp,
  isNumberedSpeaker,
  transcriptTurns,
} from '@repo/validation';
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
 * The names each member is called by that no other member shares: their
 * full, first and last name. Never an office: "the treasurer" in a
 * transcript is as often someone else talking about the treasurer.
 */
function ownNames(
  roster: readonly MinutesRosterMember[],
): { member: MinutesRosterMember; names: string[] }[] {
  const all = roster.map((member) => {
    const words = member.name.trim().split(/\s+/).filter(Boolean);
    const names = new Set([words.join(' '), words[0], words[words.length - 1]]);
    return { member, names: [...names].filter((name) => name?.length >= 2) };
  });
  const holders = new Map<string, Set<string>>();
  for (const { member, names } of all) {
    for (const name of names) {
      const key = name.toLowerCase();
      holders.set(key, (holders.get(key) ?? new Set()).add(member.userId));
    }
  }
  return all.map(({ member, names }) => ({
    member,
    names: names.filter((name) => holders.get(name.toLowerCase())?.size === 1),
  }));
}

/** How a turn can use a member's names, each pattern built once per draft. */
interface Called {
  member: MinutesRosterMember;
  /** Any of the names, as a word of its own. */
  mentioned: RegExp;
  /** "Caleb here", "this is Caleb.", "I'm Caleb", "my name is Caleb". */
  introduces: RegExp;
  /**
   * "Yeah, Luis. The TV in the basement is dead. ...": a name on its own
   * that opens a turn which then goes on. It weighs no more than answering
   * to a name, since a chair opens a turn the same way ("Dante. Formal.").
   */
  signsOn: RegExp;
  opens: RegExp;
  closes: RegExp;
}

function calledBy(
  member: MinutesRosterMember,
  names: readonly string[],
): Called {
  const any = `(?:${names.map(escapeRegExp).join('|')})`;
  const name = `${any}(?![\\p{L}\\p{N}'’-])`;
  return {
    member,
    mentioned: new RegExp(`(?<![\\p{L}\\p{N}])${any}(?![\\p{L}\\p{N}])`, 'u'),
    // "Caleb here" opens its sentence, so "Is Caleb here?" is not it, and
    // "This is Priya, our new treasurer" presents somebody else.
    introduces: new RegExp(
      `^${OPENERS}(?:[Ii]t['’]s\\s+)?${name}\\s+here(?![\\p{L}\\p{N}])|(?<![\\p{L}\\p{N}])(?:[Tt]his is|[Ii]t['’]s me|I['’]m|I am|[Mm]y name(?:['’]s| is)),?\\s+${name}(?=\\s*(?:[.!]|$|,(?!\\s*(?:our|the|my|your|his|her|their|a|an|who|he|she|they)\\b)))`,
      'u',
    ),
    signsOn: new RegExp(`^${OPENERS}${any}\\.\\s`, 'iu'),
    opens: new RegExp(`^${OPENERS}${any}\\s*(?:[,.?!]|$)`, 'iu'),
    closes: new RegExp(`,\\s*${any}\\s*[.?!]*$`, 'iu'),
  };
}

/** Whether a turn's speaker says this is their name, never by asking. */
function introduces(text: string, called: Called): boolean {
  return sentencesOf(text).some(
    (sentence) => !sentence.endsWith('?') && called.introduces.test(sentence),
  );
}

function signsOn(text: string, called: Called): boolean {
  return called.signsOn.test(text) && !callsOn(text, called);
}

/**
 * Whether a turn ends by calling on this member: "Caleb, house.", "Okay
 * Caleb?", "When can he come back, Caleb?". Only its last two sentences, and
 * never a thank you, which is said to the person who just spoke.
 */
function callsOn(text: string, called: Called): boolean {
  return sentencesOf(text)
    .slice(-2)
    .some(
      (sentence) =>
        !/^\W*thank/i.test(sentence) &&
        (called.opens.test(sentence) || called.closes.test(sentence)),
    );
}

function wordsOf(text: string): string[] {
  return text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
}

function sentencesOf(text: string): string[] {
  return (text.match(/[^.?!]+(?:[.?!]+|$)/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[\p{L}\p{N}]/u.test(sentence));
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
  const known = ownNames(roster).filter(({ names }) => names.length > 0);
  // By the first word of each name, so a turn is read only for the members
  // it could be naming, and only they have their patterns built: a long
  // meeting has thousands of turns, and the patterns are slow to build.
  const byWord = new Map<string, Set<() => Called>>();
  for (const { member, names } of known) {
    let built: Called | undefined;
    const called = () => (built ??= calledBy(member, names));
    for (const name of names) {
      const [word] = wordsOf(name);
      if (word) byWord.set(word, (byWord.get(word) ?? new Set()).add(called));
    }
  }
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
      const heard = new Set(
        wordsOf(turn.text).flatMap((word) => [...(byWord.get(word) ?? [])]),
      );
      for (const called of heard) {
        const names = called();
        const { userId } = names.member;
        if (label && introduces(turn.text, names)) {
          add(label, userId, INTRODUCED);
        } else if (label && signsOn(turn.text, names)) {
          add(label, userId, SIGNED_ON);
        } else if (label && names.mentioned.test(turn.text)) {
          add(label, userId, SPOKE_OF);
        }
        if (next && next !== label && callsOn(turn.text, names)) {
          add(next, userId, ANSWERED);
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
        const named = known.filter(({ names }) =>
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
 * the lock", "I can do that", "yeah, I got it", "on it". "I can't" and "I
 * should not" turn it down, and two people named together ("Marcus and I
 * will") name no one owner.
 */
const TAKES_IT_ON =
  /\b(?:I['’]ll|I will|I can|I could|I['’]d be|I['’]m (?:going to|gonna|on it|happy to)|I got (?:it|that|this|you)|I['’]ve got (?:it|that|this|you)|I have to|I need to|I should|I was going to|let me|leave it (?:to|with) me|put me down)\b(?!['’]t|\s+(?:not|never)\b)|(?:^|[.,!?:]\s*|\b(?:yeah|yep|yes|okay|already)\s+)on it\b(?=\s*(?:[.,!?]|$))/i;
const WITH_ANOTHER =
  /(?<!\p{L})(?:\p{Lu}\p{L}+ and I(?!['’\p{L}])|[Mm]e and|and me(?!\p{L}))/u;

export function takesItOn(quote: string): boolean {
  return TAKES_IT_ON.test(quote) && !WITH_ANOTHER.test(quote);
}

const OF_SELF = /\b(?:I|me)\b/;
const TURNS_DOWN =
  /\bI(?:['’]m| am| was)? (?:not|never)\b|\bI (?:can|could|do|did|wo|would|should|have|had)(?:n['’]t|['’]t| not| never)\b|\bnot me\b/i;

/**
 * Whether the words are about the person saying them at all, and don't turn
 * it down: "if I call him tomorrow", "two more, find me after". Too little to
 * know they took a job on, enough to back someone who read that they did.
 */
export function speaksForSelf(quote: string): boolean {
  return (
    OF_SELF.test(quote) && !TURNS_DOWN.test(quote) && !WITH_ANOTHER.test(quote)
  );
}
