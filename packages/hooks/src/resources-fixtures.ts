import type { components } from "@repo/api-sdk";
import type { TicketColour } from "@repo/theme/paper";
import type { ActivityMinutesToWrite } from "./activity-rows";
import { buildResourceIndex, resourceAudienceLabel } from "./resources-browse";
import {
  isMinutesPlace,
  lastMeeting,
  minutesList,
  minutesRootPlace,
  type MinutesReads,
  type useLastMeeting,
  type useMinutesList,
} from "./resources-minutes";
import type { ResourceViewer } from "./resource-menu";
import type { ResourceFolderRow, ResourcesData } from "./resources-view";

/**
 * For specs only: rows for the Resources specs, typed from the API's own
 * schemas so a contract change breaks them at compile time. A `.ts` file,
 * like `rush-fixtures.ts`, because the apps' Resources specs import it too
 * (`@repo/hooks/resources-fixtures`); no product code does.
 */
export type FolderRow = ResourceFolderRow;
export type DocumentRow = components["schemas"]["ChapterDocumentDto"];

let nextId = 0;

/**
 * Starts the rows' ids over. A spec that names a row by its id
 * (`folder-3`, `doc-6`) calls it before each case builds its library.
 */
export function resetResourceRowIds(): void {
  nextId = 0;
}

export function folderRow(
  name: string,
  over: Partial<FolderRow> = {},
): FolderRow {
  nextId += 1;
  return {
    id: `folder-${nextId}`,
    chapter_id: "chapter-1",
    name,
    sort_order: 0,
    created_at: "2026-11-01T00:00:00Z",
    pinned_at: null,
    who_can_see: null,
    can_edit: [],
    can_manage: [],
    my_level: "view",
    my_can_add: false,
    drive_folder_id: null,
    minutes_series_key: null,
    ...over,
  };
}

export function documentRow(
  title: string,
  over: Partial<DocumentRow> = {},
): DocumentRow {
  nextId += 1;
  return {
    id: `doc-${nextId}`,
    chapter_id: "chapter-1",
    title,
    description: null,
    folder: null,
    storage_path: `chapter-1/${nextId}.pdf`,
    uploaded_by: "user-uploader",
    created_at: "2026-11-01T00:00:00Z",
    content_type: "application/pdf",
    byte_size: 1024,
    document_type: null,
    effective_date: null,
    pinned_at: null,
    drive_file_id: null,
    drive_modified_at: null,
    drive_url: null,
    drive_held_folder_id: null,
    drive_link_status: null,
    drive_synced_at: null,
    who_can_see: null,
    also_seen_by: null,
    meeting_id: null,
    event_id: null,
    ...over,
  };
}

/** A folder whose id is its name (`folder-House`), for a spec that opens it by id. */
export function namedFolderRow(
  name: string,
  over: Partial<FolderRow> = {},
): FolderRow {
  return folderRow(name, { id: `folder-${name}`, ...over });
}

/** A file in House by a fixed id, its storage path named for it. */
export function houseFileRow(
  id: string,
  title: string,
  over: Partial<DocumentRow> = {},
): DocumentRow {
  return documentRow(title, {
    id,
    folder: "House",
    storage_path: `chapter-1/${id}.pdf`,
    ...over,
  });
}

/** A copy from the connected Drive folder, changed in Drive at `modified`. */
export function driveCopy(
  title: string,
  folder: string,
  modified: string,
  over: Partial<DocumentRow> = {},
): DocumentRow {
  return documentRow(title, {
    folder,
    uploaded_by: null,
    // Every copy arrived when the Drive was connected.
    created_at: "2026-11-27T12:00:00Z",
    drive_file_id: `drive-${title}`,
    drive_modified_at: modified,
    drive_url: `https://drive.google.com/file/d/${encodeURIComponent(title)}/view`,
    ...over,
  });
}

/** A folder sync made, officers only as the real Drive's are. */
export function driveFolder(
  name: string,
  over: Partial<FolderRow> = {},
): FolderRow {
  return folderRow(name, {
    drive_folder_id: `drive-folder-${name}`,
    who_can_see: ["tier:officers"],
    ...over,
  });
}

export type MeetingRow = components["schemas"]["MeetingListItemDto"];

/**
 * The row that files a meeting's posted minutes in Resources (#5949): no
 * file, its minutes' id, and what the Minutes list shows of them.
 */
export function minutesDocument(
  meetingId: string,
  folder: string,
  minutes: Partial<NonNullable<DocumentRow["minutes"]>> & {
    event_name: string;
    event_start_time: string;
  },
  over: Partial<DocumentRow> = {},
): DocumentRow {
  return documentRow(minutes.event_name, {
    folder,
    storage_path: null,
    uploaded_by: null,
    content_type: null,
    byte_size: null,
    meeting_id: meetingId,
    minutes: {
      meeting_id: meetingId,
      meeting_type: "chapter",
      other_label: null,
      decision_count: 0,
      action_item_count: 0,
      recorded: false,
      gist: null,
      // Its gist is the first of its lines, as the API writes them.
      in_short: minutes.gist ? [minutes.gist] : [],
      decided: [],
      ...minutes,
    },
    ...over,
  });
}

/** One row of `GET /v1/meetings`. */
export function meetingRow(
  id: string,
  over: Partial<MeetingRow> & { event_name: string; event_start_time: string },
): MeetingRow {
  return {
    id,
    event_id: `event-${id}`,
    meeting_type: "chapter",
    other_label: null,
    status: "posted",
    created_by: "user-secretary",
    posted_at: over.event_start_time,
    updated_at: over.event_start_time,
    series_key: null,
    series_rule: null,
    decision_count: 0,
    action_item_count: 0,
    recorded: false,
    gist: null,
    in_short: over.gist ? [over.gist] : [],
    decided: [],
    event_type_id: null,
    event_timing: "timed",
    event_start_date: null,
    event_end_date: null,
    started: true,
    recording_by: null,
    ...over,
  };
}

/** The chapter's Officers tier, as the access options name it. */
const OFFICERS_TIER = [
  { entry: "tier:officers", kind: "tier" as const, name: "Officers" },
];

/**
 * What `useResourcesData` answers for a loaded library: `folders` and
 * `documents` as places, an officer who manages and uploads unless
 * `viewer` says otherwise, folders named for `tiers`, and `over` for
 * anything else (a failure, a retry the spec watches).
 */
export function resourcesDataFixture({
  folders,
  documents,
  viewer = {},
  tiers = OFFICERS_TIER,
  over = {},
}: {
  folders: FolderRow[];
  documents: DocumentRow[];
  viewer?: Partial<ResourceViewer>;
  tiers?: Parameters<typeof resourceAudienceLabel>[1];
  over?: Partial<ResourcesData>;
}): ResourcesData {
  return {
    index: buildResourceIndex(folders, documents),
    still: null,
    unread: null,
    stuck: false,
    folderRows: folders,
    viewer: { userId: "user-me", manages: true, uploads: true, ...viewer },
    buttonsFor: { userId: "user-me", manages: true, uploads: true, ...viewer },
    driveFollows: false,
    linkGoogle: false,
    audience: (list) => resourceAudienceLabel(list, tiers),
    loading: false,
    failed: false,
    error: null,
    retrying: false,
    retry: () => {},
    ...over,
  };
}

/**
 * Backwork's reads and writes for a spec's
 * `vi.mock("@repo/hooks/use-backwork")`, at their own path so the shared
 * library reads these: `source.backwork` is its files, all in Mathematics or
 * in no department. Import it as `minutesListMocks` is.
 */
export function backworkMocks(source: {
  backwork: unknown[];
  /** How its reads stand; read when left out. */
  backworkReads?: "waiting" | "failed";
}) {
  // A read that isn't enabled answers nothing, as React Query's doesn't.
  const read = (data: () => unknown[]) => (options?: { enabled?: boolean }) => {
    const failed = source.backworkReads === "failed";
    const has = !source.backworkReads && options?.enabled !== false;
    return {
      data: has ? data() : undefined,
      isError: failed,
      error: failed ? new Error("down") : null,
      isFetching: false,
      refetch: () => {},
    };
  };
  const write = () => ({
    mutate: () => {},
    mutateAsync: async () => ({}),
    isPending: false,
  });
  return {
    useBackworkResources: read(() => source.backwork),
    useDepartments: read(() => [
      { id: "d-math", code: "MATH", name: "Mathematics" },
    ]),
    useProfessors: read(() => []),
    useBackworkCourses: read(() => []),
    useFetchBackworkResource: () => async () => ({}),
    useDeleteBackworkResource: write,
    useSaveBackworkCourse: write,
    useDeleteBackworkCourse: write,
    useUpdateDepartment: write,
    useUpdateProfessor: write,
    useMergeDepartments: write,
    useMergeProfessors: write,
  };
}

/** One file of Backwork's: Midterm 2 for MATH 1010. */
export const BACKWORK_MIDTERM = {
  id: "bw-1",
  title: "Midterm 2",
  department_id: "d-math",
  course_number: "1010",
  professor_id: null,
  year: 2025,
  semester: "Fall",
  assignment_type: "Midterm",
  assignment_number: 2,
  document_variant: "Student Copy",
  tags: null,
  is_redacted: true,
  storage_path: "chapters/c/backwork/bw-1/m.pdf",
  created_at: "2026-01-01T00:00:00Z",
};

/**
 * The Minutes list's reads for a spec's `vi.mock("@repo/hooks")`: the
 * meetings and Activity's meetings with no minutes come from `source`, read
 * when the list draws, and the list's rule is the real `minutesList`.
 * Import it inside the mock's factory (`await import(...)`), which is
 * hoisted above the spec's own imports.
 */
export function minutesListMocks(
  source: {
    meetings: MeetingRow[];
    toWrite: ActivityMinutesToWrite[];
    /** Each event type's colour, by its id; every other ticket is plain. */
    colours?: Record<string, TicketColour>;
    /** How the list's own reads stand; read when left out. */
    minutesReads?: MinutesReads;
    rereadMinutes: () => void;
  },
  /** Read lazily, so it may name a constant the spec declares below. */
  nameFor: (id: string) => string | null,
) {
  const colourOf = (id: string | null | undefined): TicketColour =>
    (id ? source.colours?.[id] : null) ?? "plain";
  return {
    useEventTypeColours: () => ({ colourOf, settled: true }),
    useLastMeeting: (
      ...[index, now, { still, writes } = {}]: Parameters<typeof useLastMeeting>
    ): ReturnType<typeof useLastMeeting> => {
      const all = index ? minutesRootPlace(index) : null;
      const row = still
        ? null
        : lastMeeting({
            index,
            // Read where there are minutes, or for someone who writes them.
            meetings: writes || all ? source.meetings : [],
            viewerId: "user-viewer",
            nameFor,
            colourOf,
            now,
          });
      return {
        row,
        all,
        failed: source.minutesReads === "failed" && !row,
        reread: source.rereadMinutes,
        waiting: !!still || source.minutesReads === "waiting",
      };
    },
    useMinutesMeetings: () => ({
      meetings: source.meetings,
      byId: new Map(source.meetings.map((row) => [row.id, row])),
      settled: true,
      failed: false,
      refetch: source.rereadMinutes,
    }),
    useMinutesList: ({
      place,
      filter,
      query,
      now,
    }: Parameters<typeof useMinutesList>[0]) => ({
      reread: source.rereadMinutes,
      reads: source.minutesReads ?? "read",
      list:
        place && isMinutesPlace(place)
          ? minutesList({
              place,
              meetings: source.meetings,
              toWrite: source.toWrite,
              viewerId: "user-viewer",
              nameFor,
              colourOf,
              now,
              filter,
              query,
            })
          : null,
    }),
  };
}

/**
 * The library's House files and a recording's minutes: a pinned bylaws,
 * last year's rush budget, and minutes filed November 20. Built after the
 * folders, so their ids follow the folders'.
 */
export function houseLibraryDocuments(): DocumentRow[] {
  return [
    documentRow("Chapter bylaws", {
      folder: "House",
      pinned_at: "2026-11-02T00:00:00Z",
    }),
    documentRow("Rush budget", {
      folder: "House",
      created_at: "2025-10-25T12:00:00Z",
    }),
    recordingMinutesRow(),
  ];
}

/** A recording's minutes filed in Minutes on November 20, with no file. */
export function recordingMinutesRow(): DocumentRow {
  return documentRow("Recording Committee Meeting", {
    folder: "Minutes",
    meeting_id: "meeting-1",
    storage_path: null,
    uploaded_by: null,
    content_type: null,
    created_at: new Date(2026, 10, 20, 12).toISOString(),
  });
}

/**
 * Nine files in House, one every three days from November 1, a PDF, a PNG
 * and a CSV in turn: more than Resources shows of a folder.
 */
export function longFolderLibrary(): {
  folders: FolderRow[];
  documents: DocumentRow[];
} {
  const folders = [folderRow("House", { my_level: "manage" })];
  const documents = Array.from({ length: 9 }, (_, at) =>
    documentRow(`Budget ${at + 1}`, {
      folder: "House",
      content_type: ["application/pdf", "image/png", "text/csv"][at % 3]!,
      created_at: new Date(2026, 10, 1 + at * 3, 12).toISOString(),
    }),
  );
  return { folders, documents };
}

/** A day in 2026 at 7 PM local, as a meeting's start. */
export function meetingDay(month: number, date: number): string {
  return new Date(2026, month, date, 19).toISOString();
}

/** R7Find's Minutes folder: a series inside it, a draft, a file. */
export function r7FindLibrary(): {
  folders: FolderRow[];
  documents: DocumentRow[];
} {
  const folders = [
    folderRow("Minutes", { minutes_series_key: "root", my_level: "manage" }),
    folderRow("Minutes / Chapter", { minutes_series_key: "series-chapter" }),
  ];
  const documents = [
    minutesDocument("m-29", "Minutes / Chapter", {
      event_name: "Chapter",
      event_start_time: meetingDay(10, 29),
      decision_count: 6,
      action_item_count: 18,
      gist: "Formal moved to the Saturday",
    }),
    minutesDocument("m-23", "Minutes", {
      event_name: "Cabinet Meeting",
      event_start_time: meetingDay(10, 23),
      meeting_type: "exec",
      decision_count: 3,
      action_item_count: 9,
    }),
    documentRow("Spring minutes.pdf", { folder: "Minutes" }),
  ];
  return { folders, documents };
}

/**
 * R7Find's meetings: Chapter on November 29 in its series, Tess's Cabinet
 * Meeting on the 23rd, both posted, and her draft for the 30th.
 */
export function r7FindMeetings(): MeetingRow[] {
  return [
    meetingRow("m-29", {
      event_name: "Chapter",
      event_start_time: meetingDay(10, 29),
      created_by: "user-viewer",
      series_key: "series-chapter",
    }),
    meetingRow("m-23", {
      event_name: "Cabinet Meeting",
      event_start_time: meetingDay(10, 23),
      meeting_type: "exec",
      created_by: "user-tess",
    }),
    meetingRow("m-30", {
      event_name: "Cabinet Meeting",
      event_start_time: meetingDay(10, 30),
      meeting_type: "exec",
      status: "draft",
      created_by: "user-tess",
      gist: "Dues vote waits for the budget",
    }),
  ];
}

/** Activity's meeting with no minutes yet: Recruitment Committee, December 1. */
export function r7FindToWrite(): ActivityMinutesToWrite[] {
  return [
    {
      event_id: "event-dec-1",
      name: "Recruitment Committee",
      start_time: meetingDay(11, 1),
      end_time: meetingDay(11, 1),
    },
  ];
}
