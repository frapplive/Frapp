import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ActivityMinutesToWrite,
  MeetingSummary,
  ResourceDocumentRow,
  ResourceFolderRow,
  ResourcesData,
} from "@repo/hooks";

// Tuesday, December 8, at noon, built from local parts so the days hold in
// any time zone (`mobile-tests-tokyo` too).
const NOW = new Date(2026, 11, 8, 12, 0);

const state = vi.hoisted(() => ({
  data: null as unknown,
  pin: vi.fn(),
  deleteFile: vi.fn(),
  move: vi.fn(),
  createFolder: vi.fn(),
  permissions: ["backwork:upload"] as string[],
  hold: null as string | null,
  backwork: [] as unknown[],
  drafts: [] as unknown[],
  fetchBackwork: vi.fn(async (id: string) => ({ id, downloadUrl: "https://files.test/a" })),
  /** `GET /v1/meetings`, and Activity's meetings with no minutes. */
  meetings: [] as MeetingSummary[],
  toWrite: [] as ActivityMinutesToWrite[],
  startMinutes: vi.fn(),
  rereadMinutes: vi.fn(),
}));

vi.mock("@/frapp/shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: state.permissions, enabledModules: {} },
    places: new Set(),
  }),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
// Backwork's reads, at their own path so the shared view's reads are these.
vi.mock("@repo/hooks/use-backwork", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-backwork")>()),
  useBackworkResources: () => ({ data: state.backwork, isError: false }),
  useDepartments: () => ({
    data: [{ id: "d-math", code: "MATH", name: "Mathematics" }],
    isError: false,
  }),
  useProfessors: () => ({ data: [], isError: false }),
  useBackworkCourses: () => ({ data: [], isError: false }),
  useBackworkDrafts: () => ({ data: state.drafts }),
  useFetchBackworkResource: () => state.fetchBackwork,
  useDeleteBackworkResource: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/more/document-file", () => ({
  shareDocumentFile: vi.fn(async () => true),
}));
vi.mock("@/lib/more/document-upload", () => ({
  canPickFiles: () => true,
  pickDocumentFile: vi.fn(async () => ({ status: "cancelled" })),
  pickDocumentPhoto: vi.fn(async () => ({ status: "cancelled" })),
  uploadDocumentVersion: vi.fn(async () => ({ status: "uploaded" })),
}));
const mutation = (mutate: (...args: unknown[]) => void) => ({
  mutate,
  mutateAsync: vi.fn(async () => ({})),
  isPending: false,
});
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/start-minutes")>()),
  useStartMinutes: () => ({ start: state.startMinutes, isPending: false }),
}));

const MEMBER_NAMES: Record<string, string> = { "user-tess": "Tess Vaughn" };

// The Minutes list's reads are this spec's own; its rule is the real one.
vi.mock("@repo/hooks", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/hooks")>();
  return {
    ...actual,
    useMinutesMeetings: () => ({
      meetings: state.meetings,
      byId: new Map(state.meetings.map((row) => [row.id, row])),
      settled: true,
      refetch: state.rereadMinutes,
    }),
    useMinutesList: ({
      place,
      filter,
      query,
      now,
    }: Parameters<typeof actual.useMinutesList>[0]) => ({
      reread: state.rereadMinutes,
      list:
        place && actual.isMinutesPlace(place)
          ? actual.minutesList({
              place,
              meetings: state.meetings,
              toWrite: state.toWrite,
              viewerId: "user-viewer",
              nameFor: (id) => MEMBER_NAMES[id] ?? null,
              now,
              filter,
              query,
            })
          : null,
    }),
    useChapterAccent: () => null,
    useNow: () => NOW.getTime(),
    useNowDate: () => NOW,
    useResourcesData: () => state.data,
    useDocumentDownloadUrl: () => mutation(vi.fn()),
    useSetDocumentPin: () => mutation(state.pin),
    useUpdateDocument: () => mutation(vi.fn()),
    useUpdateDocumentFolder: () => mutation(vi.fn()),
    useDeleteDocument: () => mutation(state.deleteFile),
    useDeleteDocumentFolder: () => mutation(vi.fn()),
    useRequestDocumentVersionUploadUrl: () => mutation(vi.fn()),
    useReplaceDocumentFile: () => mutation(vi.fn()),
    useMoveDocuments: () => mutation(state.move),
    useCreateDocumentFolder: () => mutation(state.createFolder),
    useGoogleDriveStatus: () => ({
      data: { available: true, service_account_email: null, picker: null, connection: null },
    }),
    useDocumentFolders: () => ({ refetch: vi.fn(async () => ({ data: undefined })) }),
    useSyncGoogleDrive: () => mutation(vi.fn()),
    useConnectGoogleDrive: () => mutation(vi.fn()),
  };
});

import { router } from "expo-router";
import { shareDocumentFile } from "@/lib/more/document-file";
import { buildResourceIndex, resourceAudienceLabel } from "@repo/hooks";
import { ResourcesScreen } from "@/frapp/resources/resources-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

let nextId = 0;

function folder(
  name: string,
  over: Partial<ResourceFolderRow> = {},
): ResourceFolderRow {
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

function doc(
  title: string,
  over: Partial<ResourceDocumentRow> = {},
): ResourceDocumentRow {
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
    meeting_id: null,
    ...over,
  };
}

const OFFICERS = [
  { entry: "tier:officers", kind: "tier" as const, name: "Officers" },
];

function library() {
  const folders = [
    folder("Chapter files", { drive_folder_id: "d", who_can_see: ["tier:officers"] }),
    folder("Chapter files / Committees", {
      drive_folder_id: "d-c",
      who_can_see: ["tier:officers"],
    }),
    folder("House", { my_level: "manage", my_can_add: true }),
    folder("Minutes", { minutes_series_key: "root" }),
  ];
  const documents = [
    doc("Chapter bylaws", { folder: "House", pinned_at: "2026-11-02T00:00:00Z" }),
    doc("Rush budget", { folder: "House", created_at: "2025-10-25T12:00:00Z" }),
    doc("Recording Committee Meeting", {
      folder: "Minutes",
      meeting_id: "meeting-1",
      storage_path: null,
      uploaded_by: null,
      content_type: null,
      created_at: new Date(2026, 10, 20, 12).toISOString(),
    }),
  ];
  return { folders, documents };
}

function resources(
  {
    folders,
    documents,
  }: { folders: ResourceFolderRow[]; documents: ResourceDocumentRow[] },
  manages = true,
  over: Partial<ResourcesData> = {},
): ResourcesData {
  return {
    index: buildResourceIndex(folders, documents),
    folderRows: folders,
    viewer: { userId: "user-me", manages, uploads: manages },
    audience: (list) => resourceAudienceLabel(list, OFFICERS),
    loading: false,
    failed: false,
    error: undefined,
    retrying: false,
    retry: vi.fn(),
    ...over,
  };
}

/**
 * Resources on the phone (3C3, #7295; R4Phones, R4Phones2, R4Phones3): the
 * same places and words as web, from `@repo/hooks/resources-view`.
 */
describe("the phone's Resources", () => {
  let tree: ReactTestRenderer | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    nextId = 0;
    state.data = resources(library());
    state.permissions = ["backwork:upload"];
    state.hold = null;
    state.drafts = [];
    state.backwork = [
      {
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
      },
    ];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (folderKey: string | null = null, type: string | null = null) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <ResourcesScreen folder={folderKey} type={type} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () => node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }));
  };
  const longPress = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to hold named "${start}"`);
    await act(async () =>
      node.props.onLongPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("opens on Pinned, Changed lately and the first level's folders", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Documents");
    expect(text).toContain("Backwork");
    expect(text).toContain("Pinned");
    expect(text).toContain("Chapter bylaws");
    expect(text).toContain("Changed lately");
    expect(text).toContain("Minutes · November 20");
    expect(text).toContain("Committees");
    expect(text).toContain("Empty · Officers only");
  });

  it("steps into a folder, pushed so Back steps out", async () => {
    await draw();
    await press("House");
    expect(router.push).toHaveBeenCalledWith("/x/resources?folder=folder-3");
  });

  it("titles a folder by its name, with the path under it as links", async () => {
    await draw("folder-3");
    const text = screenText(tree!);
    expect(text).toContain("House");
    expect(text).toContain("2 files · Everyone");
    expect(text).toContain("Rush budget");
    expect(text).toContain("PDF · October 2025");
    await press("Documents");
    expect(router.dismissTo).toHaveBeenCalledWith("/x/resources");
  });

  it("offers a member nothing on day one", async () => {
    state.data = resources({ folders: [], documents: [] }, false);
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("No documents yet");
    expect(text).toContain("Officers put the chapter's files here.");
    expect(named("Connect")).toBeUndefined();
  });

  it("offers an officer the ways in on day one", async () => {
    state.data = resources({ folders: [], documents: [] });
    await draw();
    expect(named("Connect")).toBeDefined();
    expect(named("New folder")).toBeDefined();
  });

  it("says it didn't load, with Try again", async () => {
    const retry = vi.fn();
    state.data = resources(library(), true, { index: null, failed: true, retry });
    await draw();
    expect(screenText(tree!)).toContain("Resources didn't load");
    await press("Try again");
    expect(retry).toHaveBeenCalled();
  });

  it("opens a file's menu as a sheet with no Open, and asks before Delete", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    const text = screenText(tree!);
    expect(text).toContain("Save or share");
    expect(text).toContain("Pin for the chapter");
    expect(text).not.toMatch(/\bOpen\b(?! in)/);
    await press("Delete");
    expect(screenText(tree!)).toContain("Delete Rush budget?");
    expect(state.deleteFile).not.toHaveBeenCalled();
  });

  // A PDF opens in the viewer only on a build with the WebView (3C8); the
  // spec runs without one, as an older store build does.
  it("hands a tapped file to the share sheet, never shows it as a page", async () => {
    await draw("folder-3");
    await press("Rush budget");
    expect(shareDocumentFile).toHaveBeenCalledWith(
      "doc-6",
      expect.anything(),
      expect.any(Function),
    );
  });

  it("opens a tapped photo in the viewer (3C8)", async () => {
    nextId = 0;
    const { folders } = library();
    state.data = resources({
      folders,
      documents: [
        doc("Formal photo", {
          folder: "House",
          content_type: "image/jpeg",
          storage_path: "chapter-1/photo.jpg",
        }),
      ],
    });
    await draw("folder-3");
    await press("Formal photo");
    expect(router.push).toHaveBeenCalledWith("/x/resource-file?id=doc-8");
    expect(shareDocumentFile).not.toHaveBeenCalled();
  });

  it("shows three changed lately, then all of them", async () => {
    const folders = [folder("House", { my_level: "manage" })];
    const documents = Array.from({ length: 9 }, (_, at) =>
      doc(`Budget ${at + 1}`, {
        folder: "House",
        content_type: ["application/pdf", "image/png", "text/csv"][at % 3]!,
        created_at: new Date(2026, 10, 1 + at * 3, 12).toISOString(),
      }),
    );
    state.data = resources({ folders, documents });
    await draw();
    expect(screenText(tree!)).not.toContain("Budget 6");
    await press("Show all");
    expect(screenText(tree!)).toContain("Budget 6");
    expect(named("Show fewer")).toBeDefined();
  });

  it("offers Upload in the header, over the place it stands in (3C6)", async () => {
    await draw("folder-3");
    await press("Upload");
    expect(router.push).toHaveBeenCalledWith("/x/resource-upload?folder=House");
  });

  it("moves a file to the folder picked in the sheet (3C6)", async () => {
    await draw("folder-3");
    await longPress("Rush budget");
    await press("Move");
    expect(screenText(tree!)).toContain("Move to folder");
    await press("Top of Documents");
    expect(state.move).toHaveBeenCalledWith(
      { document_ids: ["doc-6"], folder: null },
      expect.anything(),
    );
  });

  it("makes a folder inside the one it stands in (3C6)", async () => {
    await draw("folder-3");
    await press("More");
    await press("New folder");
    expect(screenText(tree!)).toContain("New folder in House");
  });

  it("opens a folder's Who can see and edit on its own screen (3C9)", async () => {
    await draw("folder-3");
    await press("More");
    await press("Who can see and edit");
    expect(router.push).toHaveBeenCalledWith("/x/resource-access?id=folder-3");
  });

  describe("Backwork (3C12)", () => {
    it("is offered only to a member who may browse it", async () => {
      state.permissions = [];
      await draw();
      expect(screenText(tree!)).not.toContain("Backwork");
    });

    it("lists the files, and a tap hands one to the share sheet", async () => {
      await draw();
      await press("Backwork");
      const text = screenText(tree!);
      expect(text).toContain("1 file");
      expect(
        tree!.root.findAll((node) => node.props.placeholder === "Search 1 file").length,
      ).toBeGreaterThan(0);
      expect(text).toContain("Midterm 2");
      expect(text).toContain("MATH 1010 · Mathematics · Midterm 2 · Student Copy · Fall 2025");
      await press("Midterm 2");
      expect(state.fetchBackwork).toHaveBeenCalledWith("bw-1");
      expect(shareDocumentFile).toHaveBeenCalledWith(
        "bw-1",
        expect.anything(),
        expect.any(Function),
      );
    });

    it("keeps its long press to saving, Details and an admin's Delete", async () => {
      await draw();
      await press("Backwork");
      await longPress("Midterm 2");
      let text = screenText(tree!);
      expect(text).toContain("Save or share");
      expect(text).toContain("Details");
      expect(text).not.toContain("Delete");
      act(() => tree?.unmount());
      state.permissions = ["backwork:upload", "backwork:admin"];
      await draw();
      await press("Backwork");
      await longPress("Midterm 2");
      text = screenText(tree!);
      expect(text).toContain("Delete");
      expect(text).not.toContain("Rename");
    });

    it("presents only the latest tap's share sheet", async () => {
      state.backwork = [
        ...state.backwork,
        { ...(state.backwork[0] as object), id: "bw-2", title: "Final 1", storage_path: "chapters/c/backwork/bw-2/f.pdf" },
      ];
      const asked: Array<() => boolean> = [];
      vi.mocked(shareDocumentFile).mockImplementation(async (_id, _read, shouldPresent) => {
        asked.push(shouldPresent);
        return true;
      });
      // The first file's link arrives only after the second tap.
      type Read = { id: string; downloadUrl: string };
      let release: (value: Read) => void = () => {};
      state.fetchBackwork.mockImplementationOnce(
        () => new Promise<Read>((resolve) => (release = resolve)),
      );
      await draw();
      await press("Backwork");
      await press("Midterm 2");
      await press("Final 1");
      await act(async () => release({ id: "bw-1", downloadUrl: "https://files.test/a" }));
      expect(asked).toHaveLength(2);
      // The second's sheet was asked for first; the first, once its link
      // came, is not presented over it.
      expect(asked[1]!()).toBe(false);
    });

    it("greys an admin's Delete on a lapsed chapter", async () => {
      state.permissions = ["backwork:upload", "backwork:admin"];
      state.hold = "This chapter's plan has lapsed";
      await draw();
      await press("Backwork");
      await longPress("Midterm 2");
      const del = named("Delete");
      expect(del?.props.accessibilityState).toMatchObject({ disabled: true });
    });

    it("says drafts wait on the web", async () => {
      state.drafts = [{ id: "d1" }];
      await draw();
      await press("Backwork");
      expect(screenText(tree!)).toContain(
        "1 of your uploads is a draft only you can see. Finish them on the web.",
      );
    });
  });

  describe("Minutes as one dated list (R7Find)", () => {
    const meetingDay = (month: number, date: number) =>
      new Date(2026, month, date, 19).toISOString();
    const minutesRow = (
      meetingId: string,
      inFolder: string,
      name: string,
      start: string,
      over: Partial<NonNullable<ResourceDocumentRow["minutes"]>> = {},
    ) =>
      doc(name, {
        folder: inFolder,
        meeting_id: meetingId,
        storage_path: null,
        uploaded_by: null,
        content_type: null,
        minutes: {
          meeting_id: meetingId,
          event_name: name,
          event_start_time: start,
          meeting_type: "chapter",
          other_label: null,
          decision_count: 0,
          action_item_count: 0,
          recorded: false,
          gist: null,
          ...over,
        },
      });
    const meeting = (
      id: string,
      over: Partial<MeetingSummary> & { event_name: string; event_start_time: string },
    ): MeetingSummary => ({
      id,
      event_id: `event-${id}`,
      meeting_type: "chapter",
      other_label: null,
      status: "posted",
      created_by: "user-viewer",
      posted_at: over.event_start_time,
      updated_at: over.event_start_time,
      series_key: null,
      series_rule: null,
      decision_count: 0,
      action_item_count: 0,
      recorded: false,
      gist: null,
      started: true,
      recording_by: null,
      ...over,
    });

    beforeEach(() => {
      nextId = 0;
      state.data = resources({
        folders: [
          folder("Minutes", { minutes_series_key: "root" }),
          folder("Minutes / Chapter", { minutes_series_key: "series-chapter" }),
        ],
        documents: [
          minutesRow("m-29", "Minutes / Chapter", "Chapter", meetingDay(10, 29), {
            decision_count: 6,
            action_item_count: 18,
          }),
          minutesRow("m-23", "Minutes", "Cabinet Meeting", meetingDay(10, 23), {
            meeting_type: "exec",
            decision_count: 3,
          }),
          doc("Spring minutes.pdf", { folder: "Minutes" }),
        ],
      });
      state.meetings = [
        meeting("m-29", { event_name: "Chapter", event_start_time: meetingDay(10, 29) }),
        meeting("m-23", {
          event_name: "Cabinet Meeting",
          event_start_time: meetingDay(10, 23),
          meeting_type: "exec",
          created_by: "user-tess",
        }),
        meeting("m-30", {
          event_name: "Cabinet Meeting",
          event_start_time: meetingDay(10, 30),
          meeting_type: "exec",
          status: "draft",
          created_by: "user-tess",
        }),
      ];
      state.toWrite = [
        {
          event_id: "event-dec-1",
          name: "Recruitment Committee",
          start_time: meetingDay(11, 1),
          end_time: meetingDay(11, 1),
        },
      ];
    });

    it("lists the minutes newest first in web's words, the series folder flattened", async () => {
      await draw("folder-1");
      const text = screenText(tree!);
      expect(text).toContain("Not posted yet");
      expect(text).toContain("Recruitment Committee, Tuesday, December 1");
      expect(text).toContain("Tess Vaughn is drafting");
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).toContain("6 decisions · 18 action items");
      expect(text).toContain("3 decisions");
      expect(text).not.toContain("Posted by");
      expect(text.indexOf("November 29")).toBeLessThan(text.indexOf("November 23"));
      expect(text).toContain("Spring minutes.pdf");
      expect(named("Chapter,")).toBeDefined();
      // The series folder keeps its row, and its menu, under Series.
      expect(text).toContain("Series");
    });

    // Today's Minutes view handed off from outside (3C13, #7305).
    it("stands in the Minutes folder for today's Minutes view, every series in its list", async () => {
      await draw(null, "minutes");
      const text = screenText(tree!);
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).toContain("Cabinet Meeting, Monday, November 23");
      expect(text).toContain("Series");
    });

    it("opens posted minutes at their meeting and a draft in the editor", async () => {
      await draw("folder-1");
      await press("Chapter, Sunday, November 29");
      expect(router.push).toHaveBeenCalledWith("/x/event?id=event-m-29");
      await press("Cabinet Meeting, Monday, November 30");
      expect(router.push).toHaveBeenCalledWith("/x/minutes?id=m-30");
    });

    it("starts minutes on a meeting with none with Write minutes", async () => {
      state.startMinutes.mockResolvedValue({ id: "m-new", eventName: "x", existing: false });
      await draw("folder-1");
      await press("Write minutes");
      expect(state.startMinutes).toHaveBeenCalledWith({
        kind: "event",
        event: { id: "event-dec-1", name: "Recruitment Committee" },
      });
      expect(router.push).toHaveBeenCalledWith("/x/minutes?id=m-new");
    });

    it("filters by meeting type from the header's Filter", async () => {
      await draw("folder-1");
      await press("Filter");
      // The sheet's Meetings picker, offering each type with its count.
      const picker = tree!.root.find(
        (node) => node.props.label === "Meetings" && !!node.props.options,
      );
      expect(
        (picker.props.options as { label: string }[]).map((option) => option.label),
      ).toEqual(["All 4", "Chapter 1", "Exec 2", "Committees 1"]);
      await act(async () => picker.props.onChange("exec"));
      const text = screenText(tree!);
      expect(text).not.toContain("Chapter, Sunday, November 29");
      expect(text).toContain("Cabinet Meeting, Monday, November 23");
      expect(text).toContain("Meetings: Exec");
    });

    it("draws a series folder as the list for that series", async () => {
      await draw("folder-2");
      const text = screenText(tree!);
      expect(text).toContain("Chapter, Sunday, November 29");
      expect(text).not.toContain("November 23");
    });
  });
});
