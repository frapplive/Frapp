"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { randomClientId } from "@repo/api-sdk";
import { isAuditLine } from "@repo/chat-core/cards";
import type { GroupableRow } from "@repo/chat-core/grouping";
import { compareInstants } from "@repo/chat-core/instant-order";
import { isDrawnCard } from "@repo/chat-core/message-actions";
import type { TypingLine } from "@repo/chat-core/typing-label";
import type { ChatMessage } from "@repo/chat-core/types";
import { getRecorder } from "@repo/observability/identified-posthog";
import {
  displayNameOrNull,
  memberFallbackLabel,
  UNKNOWN_MEMBER_LABEL,
} from "@repo/validation";
import { useHeldRoster, type HeldRoster } from "./use-members";

/**
 * What an open conversation checks about itself, on both apps: that my message
 * is where I can see it, that the messages are in order, and that nobody is
 * shown by a stand-in name. One that is wrong is a `check` row
 * (`spec/behavior/observability.md` § Records), which never says whose name,
 * which message or which conversation.
 */

/** A row as the list draws it; a blocked member's is a tombstone. */
export type DrawnRow = GroupableRow<ChatMessage>;

/** Where something is drawn, in the window's points: a `DOMRect` is one. */
interface Frame {
  top: number;
  height: number;
}

/** Where my message is. */
export interface Placed {
  /** Null when no row is drawn for it. */
  row: Frame | null;
  /** The part of the list a member sees: not what the header, the composer or the keyboard cover. */
  seen: Frame;
  /** No newer message is drawn under it. */
  last: boolean;
}

/** A message's author as the list names them: over it, or in a reply's quote of it. */
export interface DrawnAuthor {
  on: "message" | "quote";
  /** The message that is theirs, not the reply that quotes it. */
  messageId: string;
  drawn: string;
}

/** A name on the screen, and whose it is. */
export interface DrawnName {
  on: DrawnAuthor["on"] | "typing";
  userId: string | null;
  /** The name the message itself carries: an imported one's. */
  authorName: string | null;
  /** When the message was sent: null for somebody typing, who is there now. */
  sentAt: string | null;
  drawn: string;
}

/** As much of a row as a member needs to see it was sent. */
const SEEN_POINTS = 20;

/** Whether the message I just sent is in the part of the list that shows. */
export function mineOnScreen(placed: Placed | null): string | null {
  // An empty conversation's first message, and there is still no list.
  if (!placed) return "not-drawn";
  const { row, seen, last } = placed;
  // The list itself isn't on the screen.
  if (seen.height <= 0) return null;
  if (!row || row.height <= 0) return "not-drawn";
  const shows =
    Math.min(row.top + row.height, seen.top + seen.height) -
    Math.max(row.top, seen.top);
  if (shows >= Math.min(row.height / 2, SEEN_POINTS)) return null;
  if (row.top > seen.top) return "below";
  // Newer ones push it up, as they should.
  return last ? "above" : null;
}

const isEmpty = ({ message, visibility }: DrawnRow): boolean =>
  visibility === "visible" &&
  // One on its way, or that failed, may still wait for its file.
  message._status === "confirmed" &&
  !message.is_deleted &&
  message.content.trim() === "" &&
  message.attachment_count === 0 &&
  !message.gif &&
  !message.forwarded_from &&
  // From the chapter's old chat, some say only that a file didn't come along.
  message.kind !== "imported" &&
  // A notice of Frapp's own is its words, unless it is an audit line.
  (message.kind === "system_audit"
    ? !isAuditLine(message)
    : !isDrawnCard(message));

/** Whether the rows, oldest first, are in order, none of them twice or empty. */
export function messagesInOrder(rows: readonly DrawnRow[]): string | null {
  const ids = new Set<string>();
  for (const [index, { message }] of rows.entries()) {
    const before = rows[index - 1]?.message;
    if (before && compareInstants(before.created_at, message.created_at) > 0) {
      return "out-of-order";
    }
    // Sent from here it is known by its own id, and by the server's once it
    // answers. A message with only the server's has that as both.
    const own = new Set([message.id, message.client_message_id]);
    for (const id of own) {
      if (ids.has(id)) return "twice";
      ids.add(id);
    }
  }
  return rows.some(isEmpty) ? "empty" : null;
}

/**
 * Whether a stand-in is drawn for somebody the app can name: it holds their
 * name, or they wrote after it read who is in the chapter, and it didn't look
 * again. One who has left is in neither.
 */
export function realNames(
  names: readonly DrawnName[],
  roster: HeldRoster,
): string | null {
  const readAt = roster.readAt();
  const wrong = names.find(({ userId, authorName, sentAt, drawn }) => {
    const standIn =
      drawn === UNKNOWN_MEMBER_LABEL ||
      (userId !== null && drawn === memberFallbackLabel(userId));
    if (!standIn) return false;
    const held = userId ? roster.nameOf(userId) : null;
    const name = held || displayNameOrNull(authorName);
    // Somebody may call themselves that.
    if (name) return name !== drawn;
    return (
      held === undefined &&
      readAt !== null &&
      (sentAt ? Date.parse(sentAt) : Date.now()) > readAt
    );
  });
  return wrong?.on ?? null;
}

/** What the open conversation answers when it is asked. Nothing here is read while it scrolls. */
export interface ChatReads {
  /** The loaded messages, deleted ones too. */
  messages: () => readonly ChatMessage[];
  /** The rows the list was last given, oldest first. */
  rows: () => readonly DrawnRow[];
  /** The names the list draws, as they are drawn. */
  names: () => readonly DrawnAuthor[];
  /**
   * Finds my message by its `client_message_id` and says where it is, now or
   * once it is measured: null while the conversation has no list at all. Says
   * nothing while something is open over the list.
   */
  place: (
    clientMessageId: string,
    found: (placed: Placed | null) => void,
  ) => void;
  /** The list is moving, by a finger or by itself. */
  scrolling: () => boolean;
}

/** A list that scrolled within this is still moving. */
export const MOVING_MS = 200;

/** When the app looks after a change, and how long after that before it says so. */
const LOOK_AFTER_MS = 1_000;

type ListCheck = "messages-in-order" | "real-names";

type Typists = TypingLine["typists"];

/** Everybody named on the screen: who wrote what the list draws, and who is typing. */
function namesOnScreen(read: ChatReads & { typists: () => Typists }) {
  const byId = new Map(read.messages().map((each) => [each.id, each]));
  return [
    ...read.names().flatMap(({ on, messageId, drawn }): DrawnName[] => {
      const message = byId.get(messageId);
      if (!message) return [];
      const { sender_id, author_name, created_at } = message;
      return [
        {
          on,
          userId: sender_id,
          authorName: author_name,
          sentAt: created_at,
          drawn,
        },
      ];
    }),
    ...read.typists().map(({ id, name }): DrawnName => ({
      on: "typing",
      userId: id,
      authorName: null,
      sentAt: null,
      drawn: name,
    })),
  ];
}

/**
 * Runs the three for one open conversation. Each speaks once. Before it does it
 * looks a second time, a second later: a slow phone's list has caught up by
 * then, and what was only on its way isn't wrong.
 */
export function createChatChecks(
  read: ChatReads & { typists: () => Typists; roster: HeldRoster },
) {
  let stopped = false;

  /** My messages that aren't judged yet, each with when it is looked for next. */
  const mine = new Map<string, ReturnType<typeof setTimeout>>();
  let mineTold = false;
  const lookForMine = (id: string, again: boolean): void => {
    const timer = setTimeout(() => {
      const recorder = getRecorder();
      recorder?.check("mine-on-screen", () => {
        const takenBack = read
          .messages()
          .some((each) => each.client_message_id === id && each.is_deleted);
        // It has no row, and shouldn't.
        if (takenBack) {
          letGo(id);
          return null;
        }
        read.place(id, (placed) =>
          recorder.check("mine-on-screen", () => {
            // Let go while it was measured, or another was told already.
            if (!mine.has(id) || mineTold) return null;
            const wrong = mineOnScreen(placed);
            if (wrong && !again) {
              lookForMine(id, true);
              return null;
            }
            mine.delete(id);
            mineTold = wrong !== null;
            return wrong;
          }),
        );
        return null;
      });
    }, LOOK_AFTER_MS);
    mine.set(id, timer);
  };
  const letGo = (id?: string): void => {
    for (const each of id === undefined ? [...mine.keys()] : [id]) {
      clearTimeout(mine.get(each));
      mine.delete(each);
    }
  };

  const listRules: Readonly<Record<ListCheck, () => string | null>> = {
    "messages-in-order": () => messagesInOrder(read.rows()),
    "real-names": () => realNames(namesOnScreen(read), read.roster),
  };
  /** Those that haven't spoken. */
  const quiet = new Set(Object.keys(listRules) as ListCheck[]);
  /** What the last look found wrong. */
  let suspected = new Set<ListCheck>();
  let listTimer: ReturnType<typeof setTimeout> | undefined;
  const lookAtList = (): void => {
    listTimer ??= setTimeout(() => {
      listTimer = undefined;
      const before = suspected;
      suspected = new Set();
      for (const name of quiet) {
        getRecorder()?.check(name, () => {
          // Asked for each: it may have started since.
          if (read.scrolling()) {
            lookAtList();
            return null;
          }
          const wrong = listRules[name]();
          if (!wrong) return null;
          if (before.has(name)) {
            quiet.delete(name);
            return wrong;
          }
          suspected.add(name);
          lookAtList();
          return null;
        });
      }
    }, LOOK_AFTER_MS);
  };

  const changed = (): void => {
    if (!stopped && quiet.size > 0 && getRecorder()) lookAtList();
  };
  // Nothing is looked at behind another app, and messages come all the same.
  const offBack = getRecorder()?.onBack(changed);

  return {
    /** I sent this: a second later it should be there. */
    sent(clientMessageId: string): void {
      if (!stopped && !mineTold && getRecorder()) {
        lookForMine(clientMessageId, false);
      }
    },
    /**
     * This one was refused or deleted. Or all of them, with no id: I scrolled,
     * or opened something over the list.
     */
    letGo,
    /** The list has other rows than it had, or the typing row other names. */
    changed,
    /** The conversation is left. */
    stop(): void {
      stopped = true;
      letGo();
      clearTimeout(listTimer);
      offBack?.();
    },
  };
}

/** However its sender says it: an answer, or by failing. */
const isRefusal = (answer: unknown): boolean =>
  answer === false ||
  (typeof answer === "object" &&
    answer !== null &&
    (answer as { ok?: unknown }).ok === false);

/**
 * The three for the conversation in front, `open` being its id: null while
 * none is, as when a thread covers it on the phone. The app reads its own list;
 * who is typing is kept here, as the typing row last said it (`setTypists`).
 * `people` is who the rows are by: a name that is learned should be on them.
 * What it returns never changes, so it can be called from any handler or effect.
 */
export function useChatChecks(
  open: string | null,
  people: object,
  reads: ChatReads,
) {
  const roster = useHeldRoster();
  const latest = useRef({ ...reads, roster });
  useLayoutEffect(() => {
    latest.current = { ...reads, roster };
  });
  const typists = useRef<Typists>([]);
  const live = useRef<ReturnType<typeof createChatChecks> | null>(null);
  useEffect(() => {
    if (open === null) return;
    const checks = createChatChecks({
      messages: () => latest.current.messages(),
      rows: () => latest.current.rows(),
      names: () => latest.current.names(),
      typists: () => typists.current,
      place: (id, found) => latest.current.place(id, found),
      scrolling: () => latest.current.scrolling(),
      roster: {
        nameOf: (userId) => latest.current.roster.nameOf(userId),
        readAt: () => latest.current.roster.readAt(),
      },
    });
    live.current = checks;
    // What was kept from the last visit is drawn already.
    checks.changed();
    return () => {
      checks.stop();
      live.current = null;
    };
  }, [open]);
  useEffect(() => live.current?.changed(), [people]);
  return useMemo(() => {
    const letGo = (id?: string) => live.current?.letGo(id);
    const changed = () => live.current?.changed();
    return {
      letGo,
      changed,
      /**
       * Sends a message from this box, and looks for it in the list a second
       * later. One that is refused leaves the list again.
       */
      send: async <T>(
        going: (clientMessageId: string) => Promise<T>,
      ): Promise<T> => {
        const id = randomClientId();
        const sending = going(id);
        live.current?.sent(id);
        try {
          const answer = await sending;
          if (isRefusal(answer)) letGo(id);
          return answer;
        } catch (error) {
          letGo(id);
          throw error;
        }
      },
      /** Who the typing row draws, each time it is drawn: at every key they type. */
      setTypists: (next: Typists) => {
        const was = typists.current;
        typists.current = next;
        const same =
          next.length === was.length &&
          next.every(
            ({ id, name }, at) => was[at]?.id === id && was[at].name === name,
          );
        if (!same) changed();
      },
    };
  }, []);
}
