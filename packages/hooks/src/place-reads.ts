import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import {
  can,
  councilPending,
  hasCouncilCalendar,
  hasCouncilChapters,
  hasShellPlace,
  isModuleEnabled,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";
import { activityStandingQuery } from "./activity-standing";
import { aiSuggestionsQuery } from "./use-ai-suggestions";
import { resourcesViews } from "./backwork-view";
import { memberBirthdaysQuery } from "./calendar-birthdays";
import { useMeetingsOn } from "./chapter-gates";
import { councilChaptersQuery } from "./use-council-chapters";
import { councilEventsQuery } from "./use-council-events";
import {
  documentStarsQuery,
  documentsQuery,
  documentsSummaryQuery,
} from "./use-documents";
import { eventTypesQuery } from "./use-event-types";
import { councilOfficersQuery } from "./use-council-officers";
import { councilQuery } from "./use-councils";
import { eventQuery, eventsQuery } from "./use-events";
import {
  useActiveChapterId,
  useFrappClient,
  type FrappClient,
} from "./use-frapp-client";
import { invitedListQuery } from "./use-invites";
import { joinRequestsQuery } from "./use-join-requests";
import { meetingsQuery } from "./use-meetings";
import { openTasksQuery } from "./use-open-tasks";
import { membersQuery } from "./use-members";
import { photoAlbumQuery, photoAlbumsQuery } from "./use-photo-albums";
import { pledgeClassesQuery } from "./use-pledge-classes";
import { myPointsQuery } from "./use-points";
import { roleTiersQuery } from "./use-role-tiers";
import { rolesQuery } from "./use-roles";
import { rushPipelineQuery } from "./use-rush-pipeline";
import { suggestionBoardQuery } from "./use-suggestions";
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
 * The shell's pages that open on reads of their own: its places, and the ones
 * a council, your menu or a button leads to. Messages opens on the channel
 * list the shell holds, and Chapter settings on its own window.
 */
export type PageWithReads =
  | Exclude<ShellPlace, "messages" | "chapterSettings">
  | "tasks"
  | "profile"
  | "suggestions"
  | "councilCalendar"
  | "councilChapters";

/**
 * The reads each page waits on to draw itself, so they can be in before the
 * member gets there: once the first screen has settled (`useReadPagesAhead`),
 * or when the pointer rests on its row or a finger lands on it (#7607), as
 * Settings' rows do (`SETTINGS_PAGE_READS`). Each names the factory the
 * page's own hook reads through, and is gated as the page gates it, so
 * nothing is asked that the page wouldn't ask. Whether the page is the
 * viewer's at all is `hasPage`'s to say: a link in a message can point at any
 * page, not only one with a row in the sidebar.
 *
 * Reads the shell already holds (you, the chapter, your grants, the roster's
 * names, the channel list) are left out. In the order they are read ahead: the
 * pages opened most first.
 */
export const PLACE_READS: Readonly<
  Record<PageWithReads, (ctx: PlaceReadContext) => WarmRead[]>
> = {
  calendar: ({ client, chapterId, meetingsOn }) => [
    one(eventsQuery(client, chapterId)),
    one(tasksQuery(client, chapterId)),
    one(eventTypesQuery(client, chapterId)),
    one(memberBirthdaysQuery(client, chapterId)),
    ...(meetingsOn ? [one(meetingsQuery(client, chapterId))] : []),
  ],
  // Its suggestions are an officer's, and none in a chat only chapter, as the
  // page itself reads them (`useCalendarTaskView`).
  tasks: ({ client, chapterId, permissions, access }) => [
    one(tasksQuery(client, chapterId)),
    one(openTasksQuery(client, chapterId)),
    ...(!access.chatOnly &&
    (can("tasks:manage", permissions) || can("events:update", permissions))
      ? [one(aiSuggestionsQuery(client, chapterId))]
      : []),
  ],
  resources: ({ client, chapterId, access }) =>
    resourcesViews(access).includes("documents")
      ? [
          one(documentsSummaryQuery(client, chapterId)),
          one(documentStarsQuery(client, chapterId)),
        ]
      : [],
  directory: ({ client, chapterId, permissions, access }) => [
    one(membersQuery(client, chapterId)),
    one(rolesQuery(client, chapterId)),
    one(roleTiersQuery(client, chapterId)),
    ...(access.kind === "council"
      ? []
      : [one(pledgeClassesQuery(client, chapterId))]),
    ...(can("members:invite", permissions)
      ? [
          one(invitedListQuery(client, chapterId)),
          // Who asked to join leads a council's list.
          ...(access.kind === "council"
            ? [one(joinRequestsQuery(client, chapterId))]
            : []),
        ]
      : []),
  ],
  photos: ({ client, chapterId }) => [one(photoAlbumsQuery(client, chapterId))],
  recruitment: ({ client, chapterId }) => [
    one(rushPipelineQuery(client, chapterId)),
  ],
  // A council has no points or hours, whatever its modules say.
  profile: ({ client, chapterId, access }) =>
    access.kind === "council"
      ? []
      : [
          ...(isModuleEnabled(access.enabledModules, "points")
            ? [one(myPointsQuery(client, chapterId, "semester"))]
            : []),
          ...(isModuleEnabled(access.enabledModules, "hours")
            ? [one(activityStandingQuery(client, chapterId))]
            : []),
        ],
  councilCalendar: ({ client, chapterId }) => [
    one(councilEventsQuery(client, chapterId)),
  ],
  councilChapters: ({ client, chapterId, permissions }) => {
    const council = councilQuery(client, chapterId);
    return [
      one(councilChaptersQuery(client, chapterId)),
      one(council),
      // Refused until Frapp has approved the council, as its own read says.
      ...(can("council:chapters_manage", permissions)
        ? [
            one(councilOfficersQuery(client, chapterId), (queryClient) => {
              const read = queryClient.getQueryData(council.queryKey);
              return read !== undefined && !councilPending(read.review);
            }),
          ]
        : []),
    ];
  },
  suggestions: ({ client, chapterId }) => [
    firstPage(suggestionBoardQuery(client, chapterId)),
  ],
};

/** Whether this member has a page. */
function hasPage(page: PageWithReads, access: ShellAccess): boolean {
  switch (page) {
    case "profile":
      return true;
    // A council has no board: the API serves it to chapters (#8869).
    case "suggestions":
      return access.kind !== "council";
    case "tasks":
      return hasShellPlace("calendar", access);
    case "councilCalendar":
      return hasCouncilCalendar(access);
    case "councilChapters":
      return hasCouncilChapters(access);
    default:
      return hasShellPlace(page, access);
  }
}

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
 * A page's reads for this member (`PLACE_READS`): none for a page that isn't
 * theirs, and `null` until the chapter and their grants are known.
 */
export function usePageReads(): (page: PageWithReads) => WarmRead[] | null {
  const client = useFrappClient();
  const chapterId = useActiveChapterId();
  const access = useWarmAccess();
  const meetingsOn = useMeetingsOn();
  return useCallback(
    (page) => {
      if (!chapterId || !access) return null;
      if (!hasPage(page, access)) return [];
      const permissions = access.permissions ?? [];
      const ctx = { client, chapterId, permissions, access, meetingsOn };
      return PLACE_READS[page](ctx);
    },
    [client, chapterId, access, meetingsOn],
  );
}

/**
 * Starts a page's reads as its row is pointed at or pressed. In a browser on
 * a connection that asks to save data it does nothing. While the access check
 * is out the reads wait with every other one.
 */
export function useWarmPlace(): (page: PageWithReads | ShellPlace) => void {
  const queryClient = useQueryClient();
  const readsOf = usePageReads();
  return useCallback(
    (page) => {
      if (page === "messages" || page === "chapterSettings") return;
      startReads(queryClient, readsOf(page) ?? [], deviceConnection());
    },
    [queryClient, readsOf],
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
