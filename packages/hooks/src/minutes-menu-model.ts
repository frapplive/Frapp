"use client";

import { useEffect, useRef, useState } from "react";
import { TOAST_UNDO_WORD } from "@repo/validation";
import { canTryAgain, failureLine } from "./error-copy";
import {
  MINUTES_MENU_WORDS,
  minutesMenuEntryParts,
  minutesMenuLabel,
  type MinutesMenuKey,
  type MinutesMenuView,
} from "./minutes-menu";
import type { MeetingMinutes } from "./use-meetings";
import type { Notice } from "./use-failure-line";

/** What each app does for a row that leaves for somewhere (its own router). */
export type MinutesMenuMoves = Record<
  Exclude<MinutesMenuKey, "details" | "delete">,
  (meeting: MeetingMinutes) => void
>;

/**
 * The minutes' ⋯ as both apps hold it (#7897 row 11): the viewer's rows by
 * `minutesMenuKeys`, Edit details and Delete minutes opened in place, and
 * every other row handed to the app's own `moves`. Web
 * (`apps/web/frapp/minutes/minutes-menu.tsx`) and the phone
 * (`apps/mobile/frapp/minutes/minutes-menu.tsx`) give each row its symbol
 * through `make` and draw the details form and the delete question.
 */
export function useMinutesMenuModel<E>({
  view,
  canEditEvents,
  moves,
  make,
  onDeleted,
}: {
  view: MinutesMenuView;
  /**
   * `events:update` with `members:view` (Mark who was there). The app reads
   * it through `@repo/hooks`' `useMyPermissions`, which its specs mock.
   */
  canEditEvents: boolean;
  moves: MinutesMenuMoves;
  make: (
    key: MinutesMenuKey,
    row: {
      label: string;
      track?: string;
      danger: boolean;
      onSelect: () => void;
    },
  ) => E;
  /**
   * After a delete lands, once its question has closed: where the page goes.
   * Not when it has been left already.
   */
  onDeleted?: () => void;
}) {
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  const [details, setDetails] = useState<MeetingMinutes | null>(null);
  const [deleting, setDeleting] = useState<MeetingMinutes | null>(null);

  const entryFor = (key: MinutesMenuKey, meeting: MeetingMinutes): E =>
    make(key, {
      label: minutesMenuLabel(key, view),
      track: `Minutes menu: ${key}`,
      danger: key === "delete",
      onSelect: () =>
        key === "details"
          ? setDetails(meeting)
          : key === "delete"
            ? setDeleting(meeting)
            : moves[key](meeting),
    });

  return {
    /** The rows before the menu's line, and Delete minutes after it. */
    entriesFor: (
      meeting: MeetingMinutes,
      options: { posting?: boolean } = {},
    ) =>
      minutesMenuEntryParts(
        meeting,
        { view, canEditEvents, ...options },
        (key) => entryFor(key, meeting),
      ),
    /** The minutes Edit details is open on, or null. */
    details,
    closeDetails: () => setDetails(null),
    /** The minutes Delete is asking about, or null. */
    deleting,
    closeDeleting: () => setDeleting(null),
    /** The delete landed: the question closes, then `onDeleted`. */
    deleted: () => {
      setDeleting(null);
      if (here.current) onDeleted?.();
    },
  };
}

/**
 * Delete minutes once asked (`DELETE /v1/meetings/:id`, `can_delete`), said
 * with an Undo that brings them back (`useRestoreMeeting`). Only once they
 * are gone does an open editor drop what waits to save (`dropTyping`), so a
 * delete that fails loses nothing typed.
 *
 * It waits on each request itself rather than on `mutate`'s own callbacks:
 * those never run once the question has gone, and by Undo it always has.
 */
export async function deleteMinutes(
  {
    remove,
    restore,
  }: {
    remove: { mutateAsync: (id: string) => Promise<unknown> };
    restore: { mutateAsync: (id: string) => Promise<unknown> };
  },
  meeting: Pick<MeetingMinutes, "id">,
  {
    tell,
    dropTyping,
    onDeleted,
  }: {
    tell: (notice: Notice) => void;
    dropTyping?: () => void;
    onDeleted: () => void;
  },
): Promise<void> {
  const bringBack = async () => {
    try {
      await restore.mutateAsync(meeting.id);
      tell({ line: MINUTES_MENU_WORDS.restored });
    } catch (error) {
      tell({
        line: failureLine(error, MINUTES_MENU_WORDS.restoreFailed),
        failed: true,
        again: canTryAgain(error) ? () => void bringBack() : undefined,
      });
    }
  };
  try {
    await remove.mutateAsync(meeting.id);
  } catch (error) {
    tell({
      line: failureLine(error, MINUTES_MENU_WORDS.deleteFailed),
      failed: true,
    });
    return;
  }
  dropTyping?.();
  tell({
    line: MINUTES_MENU_WORDS.deleted,
    long: true,
    action: { label: TOAST_UNDO_WORD, onAction: () => void bringBack() },
  });
  onDeleted();
}
