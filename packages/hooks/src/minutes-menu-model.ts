"use client";

import { useState } from "react";
import { failureLine } from "./error-copy";
import {
  MINUTES_MENU_WORDS,
  minutesMenuEntryParts,
  minutesMenuLabel,
  type MinutesMenuKey,
  type MinutesMenuView,
} from "./minutes-menu";
import type { MeetingMinutes } from "./use-meetings";
import type { Tell } from "./use-failure-line";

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
  /** After a delete lands, once its question has closed. */
  onDeleted?: () => void;
}) {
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
      options: { posting?: boolean; without?: readonly MinutesMenuKey[] } = {},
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
      onDeleted?.();
    },
  };
}

/**
 * Delete minutes once asked (`DELETE /v1/meetings/:id`, `can_delete`), on
 * the app's own `useDeleteMeeting` (mounted only while the question is up):
 * `beforeDelete` first (an open editor drops what waits to save), then the
 * delete, said with `tell`.
 */
export function deleteMinutes(
  remove: {
    mutate: (
      id: string,
      handlers: { onSuccess: () => void; onError: (error: unknown) => void },
    ) => void;
  },
  meeting: MeetingMinutes,
  {
    tell,
    beforeDelete,
    onDeleted,
  }: {
    tell: Tell;
    beforeDelete?: () => void;
    onDeleted: () => void;
  },
): void {
  beforeDelete?.();
  remove.mutate(meeting.id, {
    onSuccess: () => {
      tell(MINUTES_MENU_WORDS.deleted);
      onDeleted();
    },
    onError: (error) =>
      tell(failureLine(error, MINUTES_MENU_WORDS.deleteFailed), "failed"),
  });
}
