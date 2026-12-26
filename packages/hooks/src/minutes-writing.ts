"use client";

import { useState } from "react";
import { useNow } from "./use-now";
import {
  MINUTES_PAGE_EDITOR_COPY,
  memberLabel,
  minutesDraftTasksOf,
  minutesVoteOutcome,
  withActionItemWho,
  withTellMessage,
  withTellRecipient,
  withoutTell,
  type ActionItemWho,
  type MeetingActionItem,
  type MeetingContent,
  type MeetingDecision,
} from "@repo/validation";
import { minutesComingUpOf } from "./event-minutes";
import type { MinutesEditor } from "./minutes-editor";
import { withDraftActionItem } from "./minutes-page";
import { useMemberDisplayNames } from "./use-members";
import { useViewerUserId } from "./use-user";

/**
 * Minutes being written, over whichever page they are written on
 * (`useMinutesEditorOver`'s `editor`): a draft on its meeting's page, and any
 * set on the minutes' own (`/minutes`). It answers each part as the person
 * writes it and the one change behind every press, for web's and the phone's
 * `frapp/minutes/minutes-writing.tsx` to draw in the shapes the minutes are
 * read in.
 *
 * Tabled, Announcements and Discussion stay a row with Add until they hold
 * something or are opened.
 */

const EXTRAS = ["tabled", "announcements", "discussion_log"] as const;
export type MinutesExtra = (typeof EXTRAS)[number];
/** The ones that are one field of words, which can be cleared to retype. */
const TYPED_EXTRAS = ["announcements", "discussion_log"] as const;

const EXTRA_TITLES: Record<MinutesExtra, string> = {
  tabled: MINUTES_PAGE_EDITOR_COPY.tabled,
  announcements: MINUTES_PAGE_EDITOR_COPY.announcements,
  discussion_log: MINUTES_PAGE_EDITOR_COPY.discussion,
};

/**
 * A decision as it is written: with a headline of its own, that is typed over
 * its full text; without one, its text is all there is.
 */
export function minutesDecisionDraft(decision: MeetingDecision): {
  title: string;
  /** Typed under the title, or null where the title is the text. */
  body: string | null;
  /** "Passed 5 to 1", or No count. */
  vote: string;
  withTitle: (typed: string) => Partial<MeetingDecision>;
} {
  const { headline } = decision;
  const split = typeof headline === "string" && headline !== decision.text;
  return {
    title: split ? headline : decision.text,
    body: split ? decision.text : null,
    vote: minutesVoteOutcome(decision.vote) || MINUTES_PAGE_EDITOR_COPY.noCount,
    // Both fields where one line is all there is, so an old headline never
    // stays over new words.
    withTitle: (typed) =>
      split
        ? { headline: typed }
        : { text: typed, ...(headline != null ? { headline: typed } : {}) },
  };
}

type Rows = "decisions" | "action_items" | "tabled";

export function useMinutesWriting(
  editor: Pick<MinutesEditor, "draft" | "isDraft" | "edit" | "addRow">,
) {
  const { content } = editor.draft;
  const now = new Date(useNow());
  const viewerId = useViewerUserId();
  const { nameFor } = useMemberDisplayNames();
  const [opened, setOpened] = useState<readonly MinutesExtra[]>([]);
  // Messages go out only as a draft posts: posted minutes hold only tasks.
  const items = minutesDraftTasksOf(
    editor.isDraft
      ? content.action_items
      : content.action_items.map((item) => ({ ...item, tell: null })),
    (userId) => memberLabel(nameFor(userId), userId),
    viewerId,
  );

  const change = <K extends Rows>(
    list: K,
    index: number,
    patch: Partial<MeetingContent[K][number]> | null,
  ) =>
    editor.edit({
      [list]: content[list].flatMap((row, at) =>
        at !== index ? [row] : patch ? [{ ...row, ...patch }] : [],
      ),
    } as Partial<MeetingContent>);
  const changeItem = (
    index: number,
    update: (item: MeetingActionItem) => MeetingActionItem | null,
  ) =>
    editor.edit({
      action_items: withDraftActionItem(content.action_items, index, update),
    });

  const holds: Record<MinutesExtra, boolean> = {
    tabled: content.tabled.length > 0,
    announcements: content.announcements.trim() !== "",
    discussion_log: content.discussion_log.trim() !== "",
  };
  // One that held words keeps its field while they are cleared to retype.
  const arrived = TYPED_EXTRAS.filter(
    (key) => holds[key] && !opened.includes(key),
  );
  if (arrived.length > 0) setOpened([...opened, ...arrived]);
  const isOpen = (key: MinutesExtra) => holds[key] || opened.includes(key);

  return {
    content,
    edit: editor.edit,
    addRow: editor.addRow,
    /** One row of a list changed; `null` takes it away. */
    change,
    items,
    /** Every press on an action item, each by its place in the minutes. */
    item: {
      retitle: (index: number, text: string) =>
        change("action_items", index, { text }),
      setWho: (index: number, who: ActionItemWho) =>
        changeItem(index, (item) => withActionItemWho(item, who)),
      setDue: (index: number, due_date: string | null) =>
        change("action_items", index, { due_date }),
      remove: (index: number) => change("action_items", index, null),
      tellTo: (index: number, to: Parameters<typeof withTellRecipient>[1]) =>
        changeItem(index, (item) => withTellRecipient(item, to)),
      tellWords: (index: number, message: string) =>
        changeItem(index, (item) => withTellMessage(item, message)),
      makeTask: (index: number) => changeItem(index, withoutTell),
    },
    /** The dates the draft names, only shown: they are not on the calendar. */
    comingUp: minutesComingUpOf(content.dates, {
      events: [],
      colourOf: () => "plain",
      now,
    }),
    isOpen,
    /** Any of them holds something or was opened. */
    anyOpen: EXTRAS.some(isOpen),
    /** The parts still waiting for their Add. */
    closed: EXTRAS.filter((key) => !isOpen(key)).map((key) => ({
      key,
      title: EXTRA_TITLES[key],
    })),
    open: (key: MinutesExtra) => {
      setOpened((was) => (was.includes(key) ? was : [...was, key]));
      if (key === "tabled" && content.tabled.length === 0) {
        editor.addRow("tabled");
      }
    },
  };
}

export type MinutesWriting = ReturnType<typeof useMinutesWriting>;
