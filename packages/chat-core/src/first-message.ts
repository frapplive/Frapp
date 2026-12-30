/**
 * The message written in New message (R15Messages), on its way to the
 * conversation it starts. New message makes the conversation and opens it;
 * the conversation sends these words as it opens, through the one outbox
 * every send goes through, so the first message waits, fails and retries
 * exactly as any other does. Held in memory for the moment between the two
 * (web's panes, the phone's screens), and taken once. One module for both
 * apps, so the rule is written once (#6989).
 *
 * Until the outbox holds them the words are still New message's kept
 * draft: `onTaken` is what lets that draft go, and it runs only when the
 * conversation says they are queued (`sent`), so a conversation that never
 * opens (its list couldn't be read again), or an outbox that refuses them,
 * leaves them under the pencil (#7064).
 */
import { randomClientId } from "@repo/api-sdk";
import type { components } from "@repo/api-sdk/types";
import { FIRST_MESSAGE_WORDS } from "@repo/validation";
import { countsAsUnsaved } from "./unsaved-work";

type Staged = {
  text: string;
  onTaken?: () => void;
  by?: string | null;
  clientMessageId?: string;
  /** Not to be sent: the conversation takes no words now. */
  held?: true;
};

const staged = new Map<string, Staged>();

/**
 * `by` is who wrote the words, where the caller knows: only that member's
 * conversation takes them, since the app can outlive a sign-out.
 * `clientMessageId` is the id the words were already sent under as a request
 * whose answer was lost: they go under the same one, so they arrive once.
 */
export function stageFirstMessage(
  channelId: string,
  text: string,
  onTaken?: () => void,
  by?: string | null,
  clientMessageId?: string,
): void {
  staged.set(channelId, { text, onTaken, by, clientMessageId });
}

/**
 * Leaves the words in a conversation that takes none until somebody writes
 * back: they wait in its box, for the member to send.
 */
export function leaveFirstMessage(
  channelId: string,
  text: string,
  onTaken: () => void,
  by: string | null,
): void {
  staged.set(channelId, { text, onTaken, by, held: true });
}

/** The words handed to a conversation, and how it says they are queued. */
export type FirstMessage = {
  text: string;
  /**
   * The outbox holds the words: lets New message's kept draft go. Runs
   * once, however often it is called.
   */
  sent: () => void;
  /** The id they go under, when they have one already. */
  clientMessageId?: string;
};

/**
 * The words staged for a conversation, handed over once. Words staged by
 * one member are never handed to another (`by`, on both sides): someone
 * else signed in since, so they are dropped, unsent. New message's kept
 * draft stays until the conversation calls `sent`. `held` takes those that
 * only wait in its box ({@link leaveFirstMessage}).
 */
export function takeFirstMessage(
  channelId: string,
  by?: string | null,
  { held = false }: { held?: boolean } = {},
): FirstMessage | null {
  const entry = staged.get(channelId);
  if (!entry || (entry.held ?? false) !== held) return null;
  staged.delete(channelId);
  if (entry.by != null && by != null && entry.by !== by) return null;
  let done = false;
  const { text, clientMessageId } = entry;
  return {
    text,
    ...(clientMessageId && { clientMessageId }),
    sent: () => {
      if (done) return;
      done = true;
      entry.onTaken?.();
    },
  };
}

/**
 * Sends New message's words in the conversation they started, one rule for
 * both apps. The kept draft is let go the moment the outbox holds them
 * (`onQueued`), not when the send resolves: online that is after the POST,
 * and a send that resolves without queueing anything (no viewer yet) must
 * not let it go either.
 *
 * Refused (the outbox couldn't hold them: storage full or unavailable),
 * they stay New message's kept draft, which lives in memory and so outlasts
 * the storage that failed. They are also put in this conversation's
 * composer when it is empty, to send from where the member is, and the
 * line says where they are. The line is shown as it is: the refusal is the
 * device's storage, which no server or connection reason describes.
 */
export async function sendFirstMessage(
  first: FirstMessage,
  how: {
    send: (
      text: string,
      opts: {
        keepDraft: true;
        onQueued: () => void;
        clientMessageId?: string;
      },
    ) => Promise<unknown>;
    composerEmpty: () => boolean;
    putInComposer: (text: string) => void;
    toast: (line: string) => void;
  },
): Promise<void> {
  const { text, sent, clientMessageId } = first;
  try {
    await how.send(text, {
      keepDraft: true,
      onQueued: sent,
      ...(clientMessageId && { clientMessageId }),
    });
  } catch {
    if (how.composerEmpty()) {
      how.putInComposer(first.text);
      how.toast(FIRST_MESSAGE_WORDS.inComposer);
    } else {
      how.toast(FIRST_MESSAGE_WORDS.inNewMessage);
    }
  }
}

/** Someone at another chapter, for the job they do there. */
export type OutsidePerson = components["schemas"]["OutsidePersonDto"];

/** What tells one of them from another: someone can be in two chapters. */
export const outsidePersonKey = ({
  user_id,
  chapter,
}: {
  user_id: string | null;
  chapter: { id: string | null };
}) => `${user_id}:${chapter.id}`;

/** Someone in To: a member of the writer's own chapter by id, or an outsider. */
export type DraftPerson = string | OutsidePerson;

export const draftKeyOf = (person: DraftPerson): string =>
  typeof person === "string" ? person : outsidePersonKey(person);

/**
 * A new message being written: who it is to and what it says. Closing New
 * message keeps it, so the pencil brings it back as it was left;
 * sending it, or emptying it, lets it go. Kept for the visit, per
 * member and chapter, and never written to the device.
 */
export type NewMessageDraft = {
  /** The people picked, in the order they were picked. */
  to: readonly DraftPerson[];
  text: string;
  /** What was being written to others before these, to come back to. */
  aside?: NewMessageDraft;
  /** They were put here by Message all, and nobody was added or taken out since. */
  fromAll?: true;
  /**
   * The id these words were sent under as a request, kept until an answer
   * comes back: pressing Send again asks once, not twice. It goes as soon as
   * the words or who they are for change.
   */
  clientMessageId?: string;
};

export const NO_DRAFT: NewMessageDraft = { to: [], text: "" };
const drafts = new Map<string, NewMessageDraft>();
const listeners = new Set<() => void>();
countsAsUnsaved(
  () => staged.size > 0 || [...drafts.values()].some(isWorthKeeping),
);

const draftKey = (viewerId: string | null, chapterId: string | null) =>
  `${viewerId ?? ""}:${chapterId ?? ""}`;

/** Spaces alone are held for whoever is typing them, and count as nothing. */
function isWorthKeeping({ to, text }: NewMessageDraft): boolean {
  return to.length > 0 || text.trim() !== "";
}

export function readNewMessageDraft(
  viewerId: string | null,
  chapterId: string | null,
): NewMessageDraft {
  return drafts.get(draftKey(viewerId, chapterId)) ?? NO_DRAFT;
}

export function keepNewMessageDraft(
  viewerId: string | null,
  chapterId: string | null,
  draft: NewMessageDraft,
): void {
  const key = draftKey(viewerId, chapterId);
  const empty = draft.to.length === 0 && draft.text === "";
  const kept = empty ? draft.aside : draft;
  if (kept) drafts.set(key, kept);
  else drafts.delete(key);
  for (const listener of listeners) listener();
}

/** Whether both are to exactly the same people. */
export function sameTo(
  a: readonly DraftPerson[],
  b: readonly DraftPerson[],
): boolean {
  const keys = new Set(a.map(draftKeyOf));
  return (
    keys.size === b.length && b.every((each) => keys.has(draftKeyOf(each)))
  );
}

/** Other words are another request. */
export const withWords = (
  draft: NewMessageDraft,
  text: string,
): NewMessageDraft =>
  text === draft.text ? draft : { ...draft, text, clientMessageId: undefined };

/** To these people by hand, so the words were never sent to them. */
const toPeople = (
  draft: NewMessageDraft,
  to: readonly DraftPerson[],
): NewMessageDraft => ({
  ...draft,
  to,
  fromAll: undefined,
  clientMessageId: undefined,
});

/** `person` after the others, once, whichever chapter they were picked in. */
export function withPerson(
  draft: NewMessageDraft,
  person: DraftPerson,
): NewMessageDraft {
  const idOf = (each: DraftPerson) =>
    typeof each === "string" ? each : each.user_id;
  return draft.to.some((each) => idOf(each) === idOf(person))
    ? draft
    : toPeople(draft, [...draft.to, person]);
}

/** Both messages' words, one under the other. */
const joined = (first: string, then: string) =>
  [first, then].filter((each) => each.trim() !== "").join("\n");

/**
 * Without them. Once nobody is left, what was set aside for them comes back,
 * with any words written since under its own.
 */
export function withoutPeople(
  draft: NewMessageDraft,
  keys: ReadonlySet<string>,
): NewMessageDraft {
  const to = draft.to.filter((each) => !keys.has(draftKeyOf(each)));
  if (to.length === draft.to.length) return draft;
  const { text, aside } = draft;
  if (to.length > 0 || !aside) return toPeople(draft, to);
  if (text.trim() === "") return aside;
  return withWords(aside, joined(aside.text, text));
}

/**
 * Without people who can't be written to anymore, whom nobody took out. The
 * words are then to nobody: joined to what was set aside, the next press on
 * Send would give them to somebody else.
 */
export function withoutGone(
  draft: NewMessageDraft,
  keys: ReadonlySet<string>,
): NewMessageDraft {
  const wordsLeft =
    draft.text.trim() !== "" &&
    draft.to.length > 0 &&
    draft.to.every((each) => keys.has(draftKeyOf(each)));
  return wordsLeft ? toPeople(draft, []) : withoutPeople(draft, keys);
}

/**
 * The id the draft's words go to someone under as a request: the one they were
 * sent under before, or a new one that the draft now keeps.
 */
export function requestIdOfDraft(
  viewerId: string | null,
  chapterId: string | null,
): string {
  const draft = readNewMessageDraft(viewerId, chapterId);
  const clientMessageId = draft.clientMessageId ?? randomClientId();
  if (!draft.clientMessageId) {
    keepNewMessageDraft(viewerId, chapterId, { ...draft, clientMessageId });
  }
  return clientMessageId;
}

/** The message to `people` out of those set aside, and the rest as they were. */
function takeTheirs(
  draft: NewMessageDraft | undefined,
  people: readonly OutsidePerson[],
): { theirs?: NewMessageDraft; rest?: NewMessageDraft } {
  if (!draft) return {};
  if (sameTo(draft.to, people)) return { theirs: draft, rest: draft.aside };
  const { theirs, rest } = takeTheirs(draft.aside, people);
  return { theirs, rest: theirs ? { ...draft, aside: rest } : draft };
}

/**
 * Whether a message to others waits behind the one now started: it has words,
 * or picking who it is to was some work. One person at another chapter, or
 * everyone Message all gave it, is a press away again.
 */
const isSetAside = ({ to, text, fromAll }: NewMessageDraft): boolean =>
  to.length > 0 &&
  (text.trim() !== "" ||
    (to.length > 1 && !fromAll) ||
    to.some((person) => typeof person === "string"));

/**
 * Puts these people at other chapters in To, and nobody else. Words written to
 * nobody yet are now for them. A message to others is set aside whole, so its
 * words never change who they are for, and one to them that was set aside
 * comes back.
 */
export function writeDraftToOutside(
  viewerId: string | null,
  chapterId: string | null,
  people: readonly OutsidePerson[],
  { all = false }: { /** Message all put them there. */ all?: boolean } = {},
): void {
  const now = readNewMessageDraft(viewerId, chapterId);
  if (people.length === 0) return;
  if (sameTo(now.to, people)) {
    // As they are known now: how they are reached can have changed since.
    keepNewMessageDraft(viewerId, chapterId, { ...now, to: people });
    return;
  }
  const waits = isSetAside(now);
  const { theirs, rest } = takeTheirs(waits ? now : now.aside, people);
  const text = waits ? "" : now.text;
  keepNewMessageDraft(viewerId, chapterId, {
    ...(theirs ? withWords(theirs, joined(theirs.text, text)) : { text }),
    to: people,
    aside: rest,
    fromAll: all || theirs?.fromAll ? true : undefined,
  });
}

/** For `useSyncExternalStore`: told when any draft is kept or let go. */
export function subscribeNewMessageDrafts(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether a new message is being kept: the pencil says so. */
export function hasNewMessageDraft(
  viewerId: string | null,
  chapterId: string | null,
): boolean {
  return isWorthKeeping(readNewMessageDraft(viewerId, chapterId));
}
