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
 * draft stays until the conversation calls `sent`.
 */
export function takeFirstMessage(
  channelId: string,
  by?: string | null,
): FirstMessage | null {
  const entry = staged.get(channelId);
  if (!entry) return null;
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

/**
 * A new message being written: who it is to and what it says. Closing New
 * message keeps it, so the pencil brings it back as it was left;
 * sending it, or emptying it, lets it go. Kept for the visit, per
 * member and chapter, and never written to the device.
 */
export type NewMessageDraft = {
  /** The people picked, in the order they were picked. */
  to: readonly string[];
  text: string;
  /** Someone at another chapter, who is written to alone: `to` is empty. */
  outside?: OutsidePerson;
  /** What was being written to somebody else before `outside`, to come back to. */
  aside?: NewMessageDraft;
  /**
   * The id these words were sent to `outside` under as a request, kept until
   * an answer comes back: pressing Send again asks once, not twice. It goes as
   * soon as the words or who they are for change.
   */
  clientMessageId?: string;
};

const NO_DRAFT: NewMessageDraft = { to: [], text: "" };
const drafts = new Map<string, NewMessageDraft>();
const listeners = new Set<() => void>();
countsAsUnsaved(() => drafts.size > 0 || staged.size > 0);

const draftKey = (viewerId: string | null, chapterId: string | null) =>
  `${viewerId ?? ""}:${chapterId ?? ""}`;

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
  if (!draft.outside && draft.to.length === 0 && draft.text.trim() === "") {
    drafts.delete(key);
  } else drafts.set(key, withItsId(draft, drafts.get(key)));
  for (const listener of listeners) listener();
}

const isTo = (draft: NewMessageDraft, { user_id, chapter }: OutsidePerson) =>
  draft.outside?.user_id === user_id && draft.outside.chapter.id === chapter.id;

/** `draft`, under the id `was` had if it is still the same words to the same person. */
function withItsId(
  draft: NewMessageDraft,
  was: NewMessageDraft | undefined,
): NewMessageDraft {
  const same =
    was?.clientMessageId !== undefined &&
    draft.outside !== undefined &&
    isTo(was, draft.outside) &&
    was.text === draft.text;
  return same ? { clientMessageId: was.clientMessageId, ...draft } : draft;
}

/**
 * The id the draft's words go to `outside` under: the one they were sent under
 * before, or a new one that the draft now keeps.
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

/** The message to `outside` out of those set aside, and the rest as they were. */
function takeTheirs(
  draft: NewMessageDraft | undefined,
  outside: OutsidePerson,
): { theirs?: NewMessageDraft; rest?: NewMessageDraft } {
  if (!draft) return {};
  if (isTo(draft, outside)) return { theirs: draft, rest: draft.aside };
  const { theirs, rest } = takeTheirs(draft.aside, outside);
  return { theirs, rest: theirs ? { ...draft, aside: rest } : draft };
}

/**
 * Puts someone at another chapter in To, alone. Words written to nobody yet
 * are now for them. A message to somebody else is set aside whole, so its
 * words never change who they are for, and one to them that was set aside
 * comes back.
 */
export function writeDraftToOutside(
  viewerId: string | null,
  chapterId: string | null,
  outside: OutsidePerson,
): void {
  const now = readNewMessageDraft(viewerId, chapterId);
  const toOthers =
    now.to.length > 0 ||
    (now.outside !== undefined &&
      !isTo(now, outside) &&
      now.text.trim() !== "");
  const { theirs, rest } = takeTheirs(toOthers ? now : now.aside, outside);
  keepNewMessageDraft(viewerId, chapterId, {
    to: [],
    text: theirs?.text ?? (toOthers ? "" : now.text),
    outside,
    ...(rest && { aside: rest }),
    ...(theirs?.clientMessageId && {
      clientMessageId: theirs.clientMessageId,
    }),
  });
}

/**
 * Takes them out of To again. What was set aside for them comes back, with
 * any words written since under its own.
 */
export function takeOutsideFromDraft(
  viewerId: string | null,
  chapterId: string | null,
): void {
  const { text, aside } = readNewMessageDraft(viewerId, chapterId);
  if (aside && text.trim() === "") {
    return keepNewMessageDraft(viewerId, chapterId, aside);
  }
  const words = [aside?.text ?? "", text].filter((each) => each.trim() !== "");
  keepNewMessageDraft(viewerId, chapterId, {
    ...(aside ?? NO_DRAFT),
    text: words.join("\n"),
    clientMessageId: undefined,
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
  return drafts.has(draftKey(viewerId, chapterId));
}
