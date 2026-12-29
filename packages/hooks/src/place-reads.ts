import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import {
  can,
  hasShellPlace,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";
import { resourcesViews } from "./backwork-view";
import { memberBirthdaysQuery } from "./calendar-birthdays";
import { useMeetingsOn } from "./chapter-gates";
import { councilEventsQuery } from "./use-council-events";
import { documentsQuery, documentsSummaryQuery } from "./use-documents";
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
import { shellLook } from "./shell-look";
import { useCurrentChapter } from "./use-chapters";
import { useMyPermissions } from "./use-user";
import {
  deviceConnection,
  firstPage,
  one,
  startReads,
  type WarmRead,
} from "./warm-reads";

/** What decides which reads a place makes for this viewer. */
export type PlaceReadContext = {
  client: FrappClient;
  chapterId: string;
  permissions: readonly string[];
  /** Which places are theirs, and which of Resources' views. */
  access: ShellAccess;
  /** The chapter has its meetings on (`useMeetingsOn`). */
  meetingsOn: boolean;
};

/**
 * The reads each of the shell's places waits on to draw itself, so its row
 * can start them when the pointer rests on it or a finger lands on it
 * (#7607), as Settings' rows do (`SETTINGS_PAGE_READS`). Each names the
 * factory the page's own hook reads through, and is gated as the page gates
 * it, so nothing is asked that the page wouldn't ask. Whether the place is the
 * viewer's at all is `useWarmPlace`'s to check: a link in a message can point
 * at any place, not only one with a row in the sidebar.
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
  calendar: ({ client, chapterId, access, meetingsOn }) =>
    access.kind === "council"
      ? [one(councilEventsQuery(client, chapterId))]
      : [
          one(eventsQuery(client, chapterId)),
          one(tasksQuery(client, chapterId)),
          one(eventTypesQuery(client, chapterId)),
          one(memberBirthdaysQuery(client, chapterId)),
          ...(meetingsOn ? [one(meetingsQuery(client, chapterId))] : []),
        ],
  resources: ({ client, chapterId, access }) =>
    resourcesViews(access).includes("documents")
      ? [one(documentsSummaryQuery(client, chapterId))]
      : [],
  directory: ({ client, chapterId, permissions, access }) => [
    one(membersQuery(client, chapterId)),
    one(rolesQuery(client, chapterId)),
    one(roleTiersQuery(client, chapterId)),
    ...(access.kind === "council"
      ? []
      : [one(pledgeClassesQuery(client, chapterId))]),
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
export type WarmRecord = {
  kind: "event" | "task" | "album" | "folder";
  /** A folder's is what its address says: its id or its full name. */
  id: string;
};

/** The place each kind of record belongs to. */
const RECORD_PLACE = {
  event: "calendar",
  task: "calendar",
  album: "photos",
  folder: "resources",
} as const satisfies Record<WarmRecord["kind"], ShellPlace>;

/** The one read a record's page waits on: an album's is its first photos. */
export function recordRead(
  { client, chapterId }: Pick<PlaceReadContext, "client" | "chapterId">,
  { kind, id }: WarmRecord & { kind: Exclude<WarmRecord["kind"], "folder"> },
): WarmRead {
  switch (kind) {
    case "event":
      return one(eventQuery(client, chapterId, id));
    case "task":
      return one(taskQuery(client, chapterId, id));
    case "album":
      return firstPage(photoAlbumQuery(client, chapterId, id));
  }
}

/**
 * A folder's files (`usePlaceFiles`), named by what Resources opened with:
 * nothing until that is here, or where it already holds them all.
 */
export function folderRead(
  queryClient: QueryClient,
  { client, chapterId }: Pick<PlaceReadContext, "client" | "chapterId">,
  id: string,
): WarmRead | null {
  const summary = queryClient.getQueryData(
    documentsSummaryQuery(client, chapterId).queryKey,
  );
  const folder = summary?.folders.find(
    (row) => row.id === id || row.name === id,
  );
  if (!folder) return null;
  const held = summary!.documents.filter((doc) => doc.folder === folder.name);
  return held.length >= folder.files
    ? null
    : one(
        documentsQuery(client, chapterId, {
          folder: folder.name,
          minutes: true,
        }),
      );
}

/** What the member may open, or `null` until it is known. */
function useWarmAccess(): ShellAccess | null {
  const chapter = useCurrentChapter().data as
    Parameters<typeof shellLook>[0] | undefined;
  const permissions = useMyPermissions().data?.permissions;
  return useMemo(
    () =>
      chapter && permissions ? shellLook(chapter, permissions).access : null,
    [chapter, permissions],
  );
}

/**
 * Starts a place's reads ahead of a visit (`PLACE_READS`). Does nothing for a
 * place that isn't theirs, until the chapter and their grants are known, or, in a browser, on a connection that asks to save
 * data. While the access check is out the reads wait with every other one.
 */
export function useWarmPlace(): (place: ShellPlace) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const access = useWarmAccess();
  const meetingsOn = useMeetingsOn();
  return useCallback(
    (place) => {
      if (!chapterId || !access || !hasShellPlace(place, access)) return;
      const permissions = access.permissions ?? [];
      const ctx = { client, chapterId, permissions, access, meetingsOn };
      startReads(queryClient, PLACE_READS[place](ctx), deviceConnection());
    },
    [queryClient, client, chapterId, access, meetingsOn],
  );
}

/** Starts a record's own read as its row is pointed at or pressed. */
export function useWarmRecord(): (record: WarmRecord) => void {
  const queryClient = useQueryClient();
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const access = useWarmAccess();
  return useCallback(
    (record) => {
      if (!chapterId || !access) return;
      if (!hasShellPlace(RECORD_PLACE[record.kind], access)) return;
      const { kind, id } = record;
      const ctx = { client, chapterId };
      const read =
        kind === "folder"
          ? folderRead(queryClient, ctx, id)
          : recordRead(ctx, { kind, id });
      if (read) startReads(queryClient, [read], deviceConnection());
    },
    [queryClient, client, chapterId, access],
  );
}
