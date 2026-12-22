import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { can, type ShellPlace } from "@repo/validation";
import { memberBirthdaysQuery } from "./calendar-birthdays";
import { useMeetingsOn } from "./chapter-gates";
import { documentFoldersQuery, documentsQuery } from "./use-documents";
import { eventTypesQuery } from "./use-event-types";
import { eventQuery, eventsQuery } from "./use-events";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { invitedListQuery } from "./use-invites";
import { meetingsQuery } from "./use-meetings";
import { membersQuery } from "./use-members";
import { photoAlbumQuery, photoAlbumsQuery } from "./use-photo-albums";
import { pledgeClassesQuery } from "./use-pledge-classes";
import { roleTiersQuery } from "./use-role-tiers";
import { rolesQuery } from "./use-roles";
import { rushPipelineQuery } from "./use-rush-pipeline";
import { taskQuery, tasksQuery } from "./use-tasks";
import { useMyPermissions } from "./use-user";
import { deviceConnection, one, startReads, type WarmRead } from "./warm-reads";

/** What decides which reads a place makes for this viewer. */
export type PlaceReadContext = {
  client: FrappClient;
  chapterId: string;
  permissions: readonly string[];
  /** The chapter has its meetings on (`useMeetingsOn`). */
  meetingsOn: boolean;
};

/**
 * The reads each of the shell's places waits on to draw itself, so its row
 * can start them when the pointer rests on it or a finger lands on it
 * (#7607), as Settings' rows do (`SETTINGS_PAGE_READS`). Each names the
 * factory the page's own hook reads through, and is gated as the page gates
 * it, so nothing is asked that the page wouldn't ask. Only a place the viewer
 * has gets a row, so a place's own access isn't asked again here.
 *
 * Reads the shell already holds (you, the chapter, your grants, the roster's
 * names, the channel list) are left out. Messages and Chapter settings have
 * none of their own to start.
 */
export const PLACE_READS: Readonly<
  Record<ShellPlace, (ctx: PlaceReadContext) => WarmRead[]>
> = {
  messages: () => [],
  chapterSettings: () => [],
  calendar: ({ client, chapterId, meetingsOn }) => [
    one(eventsQuery(client, chapterId)),
    one(tasksQuery(client, chapterId)),
    one(eventTypesQuery(client, chapterId)),
    one(memberBirthdaysQuery(client, chapterId)),
    ...(meetingsOn ? [one(meetingsQuery(client, chapterId))] : []),
  ],
  resources: ({ client, chapterId }) => [
    one(documentsQuery(client, chapterId, { minutes: true })),
    one(documentFoldersQuery(client, chapterId)),
  ],
  directory: ({ client, chapterId, permissions }) => [
    one(membersQuery(client, chapterId)),
    one(rolesQuery(client, chapterId)),
    one(roleTiersQuery(client, chapterId)),
    one(pledgeClassesQuery(client, chapterId)),
    ...(can("members:invite", permissions)
      ? [one(invitedListQuery(client, chapterId))]
      : []),
  ],
  recruitment: ({ client, chapterId }) => [
    one(rushPipelineQuery(client, chapterId)),
  ],
  photos: ({ client, chapterId }) => [one(photoAlbumsQuery(client, chapterId))],
};

/** A thing with a page of its own that a list's row opens. */
export type WarmRecord = { kind: "event" | "task" | "album"; id: string };

/** The one read a record's page waits on. */
export function recordRead(
  { client, chapterId }: Pick<PlaceReadContext, "client" | "chapterId">,
  { kind, id }: WarmRecord,
): WarmRead {
  switch (kind) {
    case "event":
      return one(eventQuery(client, chapterId, id));
    case "task":
      return one(taskQuery(client, chapterId, id));
    case "album":
      return one(photoAlbumQuery(client, chapterId, id));
  }
}

/**
 * Starts a place's reads ahead of a visit (`PLACE_READS`). Does nothing until
 * the grants are known, or, in a browser, on a connection that asks to save
 * data. While the access check is out the reads wait with every other one.
 */
export function useWarmPlace(): (place: ShellPlace) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const permissions = useMyPermissions().data?.permissions;
  const meetingsOn = useMeetingsOn();
  return useCallback(
    (place) => {
      if (!chapterId || !permissions) return;
      const ctx = { client, chapterId, permissions, meetingsOn };
      startReads(queryClient, PLACE_READS[place](ctx), deviceConnection());
    },
    [queryClient, client, chapterId, permissions, meetingsOn],
  );
}

/** Starts a record's own read as its row is pointed at or pressed. */
export function useWarmRecord(): (record: WarmRecord) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  return useCallback(
    (record) => {
      if (!chapterId) return;
      const read = recordRead({ client, chapterId }, record);
      startReads(queryClient, [read], deviceConnection());
    },
    [queryClient, client, chapterId],
  );
}
