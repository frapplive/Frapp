/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { Alert } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FloatingCreateButton } from "@/components/floating-create-button";
import { DocumentsGlyph, MinutesGlyph } from "@/components/more/more-glyphs";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { RENDER_WINDOW } from "@repo/hooks/use-render-window";

/**
 * #3399. s12 draws its floating Upload document button only for a viewer who
 * holds `chapter_docs:upload`, the permission both upload routes
 * carry, so a member never meets a control the server would refuse.
 *
 * It renders `app/(app)/documents.tsx` but lives here: a spec under `app/`
 * ships as a route module (`lib/routes.spec.ts`).
 */

let permissions: string[] = [];
let driveStatus: unknown = undefined;
let folderRows: unknown[] = [];
let documentRows: unknown[] = [];
let chapterId: string | null = "chapter-a";
let semesterRows: unknown[] | undefined = [];
const documentsArgs: unknown[][] = [];
let names: Record<string, string> = {};
const download = vi.fn();
const deleteDocument = vi.fn(async () => undefined);
const refetchFolders = vi.fn(async () => undefined);
const refetchDocuments = vi.fn(async () => undefined);
let starRows: { folder_ids: string[]; document_ids: string[] } = {
  folder_ids: [],
  document_ids: [],
};
const setStar = vi.fn(async () => undefined);
// Rename and Move to folder (#5563).
const updateDocument = vi.fn(async () => ({}));
let starsFailed = false;
const setPin = vi.fn(async () => undefined);
// Upload a new version (#6055).
let viewerId: string | null = "u-viewer";
const requestVersion = vi.fn();
const replaceFile = vi.fn();
const pickFile = vi.hoisted(() => vi.fn());
const LOADED = {
  data: [],
  isPending: false,
  isError: false,
  isFetching: false,
};

const accessQuery = vi.hoisted(() => ({
  data: undefined as
    { options: unknown[]; always: string[] | null } | undefined,
  isSuccess: false,
  isError: false,
}));

// An arrival from outside hands off to the new Resources (3C13, #7305);
// these cases open today's screen from inside the app
// (`link-arrival.spec.ts`, `link-handoff.spec.tsx`).
const handoffCalls = vi.hoisted(
  () => [] as { handoff: unknown; byLink: boolean }[],
);
vi.mock("@/lib/links/link-handoff", () => ({
  useLinkHandoff: (handoff: unknown, byLink: boolean) => {
    handoffCalls.push({ handoff, byLink });
    return false;
  },
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  usePermissionList: () => permissions,
  // Who can see (#5216): unread by default, so the upload sheet shows no row.
  useDocumentAccessOptions: () => accessQuery,
  // The upload sheet's Type (Paul 2026-11-22).
  useDocumentTypes: () => ({ data: [] }),
  // No Google Drive folder connected unless a test connects one.
  useGoogleDriveStatus: () => ({ data: driveStatus }),
  useSyncGoogleDrive: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDisconnectGoogleDrive: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCreateDocumentType: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useUpdateDocumentType: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDeleteDocumentType: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useDocuments: (...args: unknown[]) => {
    documentsArgs.push(args);
    return {
      ...LOADED,
      data: documentRows,
      refetch: refetchDocuments,
    };
  },
  useDocumentFolders: () => ({
    ...LOADED,
    data: folderRows,
    refetch: refetchFolders,
  }),
  useActiveChapterId: () => chapterId,
  useMemberDisplayNames: () => ({ byId: names }),
  useSemesters: () => ({ data: semesterRows }),
  useDeleteDocument: () => ({ mutateAsync: deleteDocument }),
  useDocumentDownloadUrl: () => ({ mutateAsync: download }),
  useRequestDocumentUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmDocumentUpload: () => ({ mutateAsync: vi.fn() }),
  useDocumentStars: () => ({
    ...LOADED,
    data: starsFailed ? undefined : starRows,
    isError: starsFailed,
    refetch: vi.fn(),
  }),
  useSetDocumentStar: () => ({ mutateAsync: setStar }),
  useUpdateDocument: () => ({ mutateAsync: updateDocument }),
  useSetDocumentPin: () => ({ mutateAsync: setPin, isPending: false }),
  useViewerUserId: () => viewerId,
  useRequestDocumentVersionUploadUrl: () => ({ mutateAsync: requestVersion }),
  useReplaceDocumentFile: () => ({ mutateAsync: replaceFile }),
}));

// The download and the share sheet (#4409) are `document-file.ts`'s, pinned
// in its own spec. This stand-in presents at once, unless a spec holds the
// sheet up (`holdSheet`), and records each document whose sheet appeared.
const presented: string[] = [];
let holdSheet: Promise<void> | null = null;
async function presentAtOnce(
  _id: string,
  payload: unknown,
  shouldPresent: () => boolean,
): Promise<boolean> {
  if (!shouldPresent()) return true;
  presented.push((payload as { forcedDownloadUrl: string }).forcedDownloadUrl);
  await holdSheet;
  return true;
}
const shareDocument = vi.fn(presentAtOnce);
// The picker is native; `document-upload.spec.ts` pins the version's wire
// steps. This stand-in runs the two calls the screen binds to its document.
vi.mock("@/lib/more/document-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/more/document-upload")>()),
  canPickFiles: () => true,
  pickDocumentFile: () => pickFile(),
  uploadDocumentVersion: async (
    image: { filename: string; contentType: string; byteSize: number },
    calls: {
      requestUploadUrl: (body: unknown) => Promise<unknown>;
      replace: (body: unknown) => Promise<unknown>;
    },
  ) => {
    try {
      await calls.requestUploadUrl({
        filename: image.filename,
        content_type: image.contentType,
        size_bytes: image.byteSize,
      });
      await calls.replace({
        storage_path: "chapters/c/documents/v2/bylaws-v2.pdf",
        content_type: image.contentType,
        byte_size: image.byteSize,
      });
      return { status: "uploaded" };
    } catch {
      return { status: "refused", reason: "Try again in a moment." };
    }
  },
}));

vi.mock("@/lib/more/document-file", () => ({
  shareDocumentFile: (...args: Parameters<typeof shareDocument>) =>
    shareDocument(...args),
}));

// The +'s New minutes (#6281): the empty Minutes view borrows the + menu's
// own hook, whose gate is `meetings:record` with the module on (its own spec
// holds the rest). This stand-in keeps the gate's permission half.
const newMinutes = vi.hoisted(() => vi.fn());
vi.mock("@/components/quick-actions/meeting-actions", async () => {
  const { can } = await import("@repo/validation");
  return {
    useMeetingQuickActions: () => ({
      newMinutes,
      canStart: can("meetings:record", permissions),
      sheets: null,
    }),
  };
});

// A purple stand-in, so a glyph painted house gold (`gold.askText`) fails.
vi.mock("@/lib/chapter-branding", () => ({
  useChapterBranding: () => ({
    accent: "#7A3FC2",
    accentPrimary: "#7A3FC2",
    accentOnPrimary: "#FFFFFF",
  }),
}));

import DocumentsScreen from "@/app/(app)/documents";
import {
  ChipRow,
  FilterChips,
  MenuChip,
  SearchField,
} from "@/components/filter-chips";
import { ListRow, PressableRow } from "@/components/list-section";
import { InlineNote } from "@/components/inline-note";
import { PlaceEmptyState } from "@/components/place-empty-state";
import { EMPTY_STATE_HUE } from "@/lib/more/destination-hue";
import { MINUTES_EMPTY_COPY } from "@repo/validation";
import { ActiveFilterChips, FilterSheet } from "@/components/filter-sheet";
import { UploadDocumentSheet } from "@/components/documents/upload-document-sheet";
import { DocumentActionsSheet } from "@/components/documents/document-actions-sheet";
import { RenameDocumentSheet } from "@/components/documents/rename-document-sheet";
import { OptionSheet } from "@/components/option-sheet";
import { MarkedCards } from "@/components/documents/marked-cards";
import { DriveFolderRow } from "@/components/documents/drive-folder-row";

const present = vi.fn();

const appliedChipNames = (tree: ReactTestRenderer) =>
  tree.root
    .findByType(ActiveFilterChips)
    .findAll(
      (node) =>
        (node.type as unknown) === "Pressable" &&
        typeof node.props.accessibilityLabel === "string",
    )
    .map((node) => node.props.accessibilityLabel as string);

const optionLabelsOf = (tree: ReactTestRenderer, key: string) =>
  filterRow(tree, key)!.options.map((option) => option.label);

// The screen's own rows: the filter sheet's rows (#5569) are `ListRow`s too.
function listRows(tree: ReactTestRenderer) {
  const inSheet = new Set(
    tree.root
      .findAllByType(FilterSheet)
      .flatMap((sheet) => sheet.findAllByType(ListRow)),
  );
  return tree.root.findAllByType(ListRow).filter((row) => !inSheet.has(row));
}

// One row of the one filter sheet (#5569), by key: folder, uploader, date,
// kind, marks, sort.
function filterRow(tree: ReactTestRenderer, key: string) {
  return (
    tree.root.findByType(FilterSheet).props.filters as {
      key: string;
      label: string;
      value: string;
      anyValue: string;
      options: { value: string; label: string }[];
      onChange: (value: string) => void;
    }[]
  ).find((row) => row.key === key);
}

/** Picks a filter sheet row's option; `null` puts it back to its "any". */
function pick(tree: ReactTestRenderer, key: string, value: string | null) {
  act(() => {
    const row = filterRow(tree, key)!;
    row.onChange(value ?? row.anyValue);
  });
}
const mounted: ReactTestRenderer[] = [];

const screen = () => (
  <FrappThemeProvider>
    <DocumentsScreen />
  </FrappThemeProvider>
);

function render(): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(screen(), {
      createNodeMock: (element) =>
        (element.type as unknown) === "BottomSheetModal"
          ? { present, dismiss: vi.fn() }
          : null,
    });
  });
  mounted.push(tree);
  return tree;
}

const uploadControls = (tree: ReactTestRenderer) =>
  tree.root.findAll(
    (node) =>
      (node.type as unknown) === "Pressable" &&
      node.props.accessibilityLabel === "Upload document",
  );

// The upload sheet (s21); the Star and Pin sheet is always mounted (#3934).
const sheets = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(UploadDocumentSheet);

afterEach(() => {
  permissions = [];
  newMinutes.mockClear();
  driveStatus = undefined;
  folderRows = [];
  documentRows = [];
  semesterRows = [];
  names = {};
  documentsArgs.length = 0;
  deleteDocument.mockReset();
  chapterId = "chapter-a";
  present.mockReset();
  download.mockReset();
  refetchFolders.mockClear();
  refetchDocuments.mockClear();
  starRows = { folder_ids: [], document_ids: [] };
  setStar.mockReset();
  updateDocument.mockReset();
  updateDocument.mockResolvedValue({});
  starsFailed = false;
  setPin.mockReset();
  viewerId = "u-viewer";
  requestVersion.mockReset();
  replaceFile.mockReset();
  pickFile.mockReset();
  presented.length = 0;
  holdSheet = null;
  shareDocument.mockReset().mockImplementation(presentAtOnce);
  act(() => {
    for (const tree of mounted.splice(0)) tree.unmount();
  });
});

describe("Documents upload (#3399)", () => {
  it.each([
    ["chapter_docs:upload", ["members:view", "chapter_docs:upload"]],
    ["the owner's wildcard", ["*"]],
  ])(
    "draws the floating create button for %s, and it opens s21",
    (_who, held) => {
      permissions = held;
      const tree = render();

      const [upload] = uploadControls(tree);
      expect(upload).toBeDefined();
      // The screen's one create action floats bottom right, in the same spot
      // as Tasks' and Service hours', not on the back row.
      expect(
        tree.root.findAllByType(FloatingCreateButton).map((b) => b.props.label),
      ).toEqual(["Upload document"]);

      act(() => {
        upload!.props.onPress();
      });
      expect(present).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    ["a member", ["members:view", "backwork:upload"]],
    ["a viewer whose permissions are still loading", []],
  ])("draws no glyph and no sheet for %s", (_who, held) => {
    permissions = held;
    const tree = render();

    expect(uploadControls(tree)).toHaveLength(0);
    expect(sheets(tree)).toHaveLength(0);
  });

  it("draws the upload the sheet closed on as a quiet first row", async () => {
    permissions = ["*"];
    documentRows = [
      {
        id: "d1",
        title: "Bylaws",
        created_at: "2026-11-01T12:00:00Z",
      },
    ];
    const tree = render();
    const sheet = () =>
      tree.root.find((node) => typeof node.props.onPending === "function");

    act(() => {
      sheet().props.onPending({ title: "Look at this", failed: null });
    });
    const rows = () => listRows(tree);
    expect(rows()[0]!.props.label).toBe("Look at this");
    expect(rows()[0]!.props.description).toBe("Uploading…");
    // No chevron and no tap while it sends: nothing to open yet.
    expect(rows()[0]!.props.onPress).toBeUndefined();
    expect(rows()[1]!.props.label).toBe("Bylaws");

    // Filed: the list re-reads, then the row gives way to the document.
    let refetched!: () => void;
    refetchDocuments.mockImplementationOnce(
      () =>
        new Promise<undefined>((resolve) => {
          refetched = () => resolve(undefined);
        }),
    );
    act(() => {
      sheet().props.onUploaded("Look at this");
    });
    expect(rows()[0]!.props.label).toBe("Look at this");
    await act(async () => refetched());
    expect(rows().map((row) => row.props.label)).toEqual(["Bylaws"]);
  });

  it("says a failed upload didn't go through, and reopens the sheet on a tap", () => {
    permissions = ["*"];
    const tree = render();
    const sheet = () =>
      tree.root.find((node) => typeof node.props.onPending === "function");

    act(() => {
      sheet().props.onPending({
        title: "Look at this",
        failed: "Couldn't upload that photo. Try again in a moment.",
      });
    });
    // Drawn even in an empty library, in place of the empty state.
    expect(tree.root.findAllByType(InlineNote)).toHaveLength(0);
    const [row] = listRows(tree);
    expect(row!.props.description).toBe("Didn't upload. Tap to try again.");
    expect(row!.props.descriptionTone).toBe("destructive");
    act(() => {
      row!.props.onPress();
    });
    expect(present).toHaveBeenCalledTimes(1);

    // Cancel in the sheet gives the upload up, and the row with it.
    act(() => {
      sheet().props.onPending(null);
    });
    expect(listRows(tree)).toHaveLength(0);
  });

  it("opens s21 on the folder s12 is filtered to", () => {
    permissions = ["*"];
    folderRows = [
      { id: "f1", name: "Minutes", sort_order: 0 },
      { id: "f2", name: "Bylaws", sort_order: 1 },
    ];
    const tree = render();
    const uploadSheet = () =>
      tree.root.find((node) => typeof node.props.onUploaded === "function");
    expect(uploadSheet().props.initialFolder).toBeNull();

    pick(tree, "folder", "Bylaws");
    expect(uploadSheet().props.initialFolder).toBe("Bylaws");
  });

  it("mounts a fresh s21 for each chapter", () => {
    // A retry s21 holds names a path minted under the chapter it was sent from.
    permissions = ["*"];
    const tree = render();
    const uploadSheet = () =>
      tree.root.find((node) => typeof node.props.onUploaded === "function");
    const first = uploadSheet();

    act(() => {
      tree.update(screen());
    });
    expect(uploadSheet()).toBe(first);

    chapterId = "chapter-b";
    act(() => {
      tree.update(screen());
    });
    expect(uploadSheet()).not.toBe(first);
  });

  it("no longer sends anyone to the web dashboard", () => {
    const tree = render();

    expect(screenText(tree)).toContain("No documents yet.");
    expect(screenText(tree)).not.toContain("web dashboard");
  });
});

/**
 * Empty-states plan rule 7 (2026-11-07): an empty library or a search miss is
 * one line where the rows would be, with the way out as its link; and opening
 * one document marks that row alone.
 */
describe("Documents states and rows", () => {
  const note = (tree: ReactTestRenderer) => tree.root.findByType(InlineNote);

  it("says the library is empty in one line, and points an uploader to +", () => {
    expect(screenText(render())).toContain("No documents yet.");
    expect(screenText(render())).not.toContain("Tap + to upload one.");

    permissions = ["chapter_docs:upload"];
    expect(screenText(render())).toContain(
      "No documents yet. Tap + to upload one.",
    );
  });

  it("names the query on a miss, and offers Search all files inside a folder", () => {
    folderRows = [{ id: "f1", name: "Bylaws", sort_order: 0 }];
    const tree = render();
    const search = () =>
      tree.root.find(
        (node) =>
          node.props.accessibilityLabel === "Search documents" &&
          typeof node.props.onChangeText === "function",
      );
    act(() => search().props.onChangeText("budget"));
    expect(screenText(tree)).toContain("No documents match “budget”.");
    expect(note(tree).props.action.label).toBe("Clear search");

    pick(tree, "folder", "Bylaws");
    expect(screenText(tree)).toContain("Nothing in Bylaws matches “budget”.");
    expect(note(tree).props.action.label).toBe("Search all files");

    act(() => note(tree).props.action.onPress());
    expect(filterRow(tree, "folder")!.value).toBe(
      filterRow(tree, "folder")!.anyValue,
    );
    expect(screenText(tree)).toContain("No documents match “budget”.");

    act(() => note(tree).props.action.onPress());
    expect(screenText(tree)).toContain("No documents yet.");
  });

  it("says not everyone can see a file with its own list or in a limited folder (#5216)", () => {
    folderRows = [
      { id: "f1", name: "Exec", sort_order: 0, who_can_see: ["tier:t-1"] },
      { id: "f2", name: "Rush", sort_order: 1 },
    ];
    documentRows = [
      {
        id: "d1",
        title: "Budget",
        folder: "Exec",
        created_at: "2026-10-03T12:00:00Z",
      },
      {
        id: "d2",
        title: "Bids",
        folder: "Rush",
        who_can_see: ["role:r-1"],
        created_at: "2026-10-02T12:00:00Z",
      },
      {
        id: "d3",
        title: "Schedule",
        folder: "Rush",
        created_at: "2026-10-01T12:00:00Z",
      },
      // Their own upload in a folder they no longer pass, so not listed.
      {
        id: "d4",
        title: "Ledger",
        folder: "Treasury",
        created_at: "2026-09-30T12:00:00Z",
      },
    ];
    const tree = render();
    const values = Object.fromEntries(
      listRows(tree).map((row) => [
        row.props.label,
        row.props.accessibilityValue,
      ]),
    );

    expect(values.Budget).toContain("Not everyone can see this");
    expect(values.Bids).toContain("Not everyone can see this");
    expect(values.Schedule ?? "").not.toContain("Not everyone can see this");
    expect(values.Ledger).toContain("Not everyone can see this");
  });

  it("marks only the opening row busy, and greys out none", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    let settle!: (value: unknown) => void;
    download.mockReturnValue(
      new Promise((resolve) => {
        settle = resolve;
      }),
    );
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    expect(rows().map((row) => row.props.busy)).toEqual([true, false]);
    expect(rows().map((row) => row.props.disabled)).toEqual([
      undefined,
      undefined,
    ]);

    await act(async () => {
      settle({ forcedDownloadUrl: "https://signed/bylaws" });
    });
    expect(rows().map((row) => row.props.busy)).toEqual([false, false]);
  });

  // A tap on another row while one is opening used to be dropped without a
  // sign. Now the latest tap wins: the spinner moves, and the first row's
  // URL, landing late, presents nothing.
  it("lets a tap on another row win while the first is still opening", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    const settle: Record<string, (value: unknown) => void> = {};
    download.mockImplementation(
      (id: string) =>
        new Promise((resolve) => {
          settle[id] = resolve;
        }),
    );
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    await act(async () => {
      rows()[1]!.props.onPress();
    });
    expect(download).toHaveBeenCalledTimes(2);
    expect(rows().map((row) => row.props.busy)).toEqual([false, true]);

    await act(async () => {
      settle.d1!({ forcedDownloadUrl: "https://signed/bylaws" });
    });
    expect(shareDocument).not.toHaveBeenCalled();
    expect(rows().map((row) => row.props.busy)).toEqual([false, true]);

    await act(async () => {
      settle.d2!({ forcedDownloadUrl: "https://signed/minutes" });
    });
    expect(shareDocument).toHaveBeenCalledTimes(1);
    expect(shareDocument).toHaveBeenCalledWith(
      "d2",
      { forcedDownloadUrl: "https://signed/minutes" },
      expect.any(Function),
    );
    expect(presented).toEqual(["https://signed/minutes"]);
    expect(rows().map((row) => row.props.busy)).toEqual([false, false]);
  });

  // The same race one step later (#4409): the first row's file is still
  // downloading when the member taps another. Its sheet must not come up over
  // the document asked for since.
  it("presents no sheet for a file that lands after another row was tapped", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    download.mockImplementation(async (id: string) => ({
      forcedDownloadUrl: `https://signed/${id}`,
    }));
    const landed: Record<string, () => void> = {};
    shareDocument.mockImplementation(
      (id: string, payload: unknown, shouldPresent: () => boolean) =>
        new Promise((resolve) => {
          landed[id] = () => {
            if (shouldPresent()) {
              presented.push(
                (payload as { forcedDownloadUrl: string }).forcedDownloadUrl,
              );
            }
            resolve(true);
          };
        }),
    );
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    expect(rows().map((row) => row.props.busy)).toEqual([true, false]);
    await act(async () => {
      rows()[1]!.props.onPress();
    });
    expect(rows().map((row) => row.props.busy)).toEqual([false, true]);

    await act(async () => {
      landed.d1!();
    });
    expect(presented).toEqual([]);
    await act(async () => {
      landed.d2!();
    });
    expect(presented).toEqual(["https://signed/d2"]);
    expect(rows().map((row) => row.props.busy)).toEqual([false, false]);
    expect(screenText(tree)).not.toContain("couldn't be opened");
  });

  // The same race, settled by a failure: the first row's signed URL is
  // refused after the member has tapped another row. That row is the one the
  // member is waiting on, so the older failure says nothing, and the newer
  // row still opens.
  it("keeps an older tap's failure off the screen once another row is tapped", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    const settle: Record<
      string,
      { resolve: (value: unknown) => void; reject: (error: Error) => void }
    > = {};
    download.mockImplementation(
      (id: string) =>
        new Promise((resolve, reject) => {
          settle[id] = { resolve, reject };
        }),
    );
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    await act(async () => {
      rows()[1]!.props.onPress();
    });

    await act(async () => {
      settle.d1!.reject(new Error("signed URL refused"));
    });
    expect(screenText(tree)).not.toContain("couldn't be opened");
    expect(rows().map((row) => row.props.busy)).toEqual([false, true]);

    await act(async () => {
      settle.d2!.resolve({ forcedDownloadUrl: "https://signed/minutes" });
    });
    expect(presented).toEqual(["https://signed/minutes"]);
    expect(screenText(tree)).not.toContain("couldn't be opened");
    expect(rows().map((row) => row.props.busy)).toEqual([false, false]);
  });

  // A file that couldn't be downloaded or shared (an expired link, no
  // network, a type the library doesn't take) says so under the list.
  it("says the document couldn't be opened when the download or sheet fails", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
    ];
    download.mockResolvedValue({ forcedDownloadUrl: "https://signed/d1" });
    shareDocument.mockResolvedValueOnce(false);
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    expect(screenText(tree)).toContain("couldn't be opened");
    expect(rows()[0]!.props.busy).toBe(false);
  });

  // A stale tap's failed download (an expired link, say) lands while the
  // member waits on a newer row: it says nothing, and the newer row opens.
  it("keeps a stale tap's failed download off the screen", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    download.mockImplementation(async (id: string) => ({
      forcedDownloadUrl: `https://signed/${id}`,
    }));
    const landed: Record<string, (ok: boolean) => void> = {};
    shareDocument.mockImplementation(
      (id: string, payload: unknown, shouldPresent: () => boolean) =>
        new Promise((resolve) => {
          landed[id] = (ok) => {
            if (ok && shouldPresent()) {
              presented.push(
                (payload as { forcedDownloadUrl: string }).forcedDownloadUrl,
              );
            }
            resolve(ok);
          };
        }),
    );
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    await act(async () => {
      rows()[1]!.props.onPress();
    });
    await act(async () => {
      landed.d1!(false);
    });
    expect(screenText(tree)).not.toContain("couldn't be opened");
    await act(async () => {
      landed.d2!(true);
    });
    expect(presented).toEqual(["https://signed/d2"]);
    expect(screenText(tree)).not.toContain("couldn't be opened");
  });

  // A stale tap that finishes while a newer row's sheet is up must leave the
  // one-sheet guard alone: clearing it would let a third tap start a second
  // presentation, which iOS refuses with "couldn't be opened".
  it("keeps the one-sheet guard while a stale tap finishes under another row's sheet", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
      { id: "d3", title: "Roster", created_at: "2026-09-01T12:00:00Z" },
    ];
    const settle: Record<string, (value: unknown) => void> = {};
    download.mockImplementation(
      (id: string) =>
        new Promise((resolve) => {
          settle[id] = resolve;
        }),
    );
    let dismiss!: () => void;
    holdSheet = new Promise((resolve) => {
      dismiss = resolve;
    });
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    await act(async () => {
      rows()[1]!.props.onPress();
    });
    await act(async () => {
      settle.d2!({ forcedDownloadUrl: "https://signed/d2" });
    });
    expect(presented).toEqual(["https://signed/d2"]);
    // d1 lands now, stale, and finishes while d2's sheet is up.
    await act(async () => {
      settle.d1!({ forcedDownloadUrl: "https://signed/d1" });
    });
    await act(async () => {
      rows()[2]!.props.onPress();
    });
    expect(download).toHaveBeenCalledTimes(2);

    await act(async () => {
      dismiss();
    });
  });

  // Back pops s12. A file still downloading then lands with no screen to
  // present over: no sheet comes up over wherever the member went.
  it("presents nothing for a file that lands after s12 has closed", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
    ];
    download.mockResolvedValue({ forcedDownloadUrl: "https://signed/d1" });
    let land!: () => void;
    shareDocument.mockImplementation(
      (_id: string, payload: unknown, shouldPresent: () => boolean) =>
        new Promise((resolve) => {
          land = () => {
            if (shouldPresent()) {
              presented.push(
                (payload as { forcedDownloadUrl: string }).forcedDownloadUrl,
              );
            }
            resolve(true);
          };
        }),
    );
    const tree = render();

    await act(async () => {
      listRows(tree)[0]!.props.onPress();
    });
    act(() => tree.unmount());
    mounted.splice(mounted.indexOf(tree), 1);
    await act(async () => {
      land();
    });
    expect(presented).toEqual([]);
  });

  // Once a document's sheet is up, a tap that reaches another row does
  // nothing. iOS refuses a second presentation, and that refusal would show
  // "couldn't be opened" over the document that did open.
  it("starts no second sheet while the first is still up", async () => {
    documentRows = [
      { id: "d1", title: "Bylaws", created_at: "2026-10-02T12:00:00Z" },
      { id: "d2", title: "Minutes", created_at: "2026-10-01T12:00:00Z" },
    ];
    download.mockImplementation(async (id: string) => ({
      forcedDownloadUrl: `https://signed/${id}`,
    }));
    let dismiss!: () => void;
    holdSheet = new Promise((resolve) => {
      dismiss = resolve;
    });
    const tree = render();
    const rows = () => listRows(tree);

    await act(async () => {
      rows()[0]!.props.onPress();
    });
    expect(presented).toEqual(["https://signed/d1"]);

    await act(async () => {
      rows()[1]!.props.onPress();
    });
    expect(download).toHaveBeenCalledTimes(1);
    expect(presented).toEqual(["https://signed/d1"]);
    expect(screenText(tree)).not.toContain("couldn't be opened");
    expect(rows().map((row) => row.props.busy)).toEqual([true, false]);

    await act(async () => {
      dismiss();
    });
    expect(rows().map((row) => row.props.busy)).toEqual([false, false]);
    expect(screenText(tree)).not.toContain("couldn't be opened");
  });

  // #5569: one search field and one Filters chip before the first file; no
  // chip row to clip at 402pt, no List | Grid, one sheet.
  it("puts one Filters chip beside the search, and nothing else over the list", () => {
    folderRows = [{ id: "f1", name: "Bylaws", sort_order: 0 }];
    documentRows = [{ id: "d1", title: "Bylaws", created_at: "2026-11-01" }];
    const tree = render();

    expect(tree.root.findAllByType(FilterChips)).toHaveLength(0);
    expect(tree.root.findAllByType(MenuChip)).toHaveLength(0);
    // The one chip row left is the applied filters' own, under the search.
    const applied = new Set(
      tree.root
        .findAllByType(ActiveFilterChips)
        .flatMap((node) => node.findAllByType(ChipRow)),
    );
    expect(
      tree.root.findAllByType(ChipRow).filter((row) => !applied.has(row)),
    ).toHaveLength(0);
    expect(tree.root.findAllByType(OptionSheet)).toHaveLength(1); // Move to folder
    expect(tree.root.findAllByType(FilterSheet)).toHaveLength(1);
    expect(
      tree.root.findAll(
        (node) =>
          typeof node.props.accessibilityLabel === "string" &&
          /^Show as (grid|list)$/.test(node.props.accessibilityLabel),
      ),
    ).toHaveLength(0);
    // Nothing is on, so no applied chips draw.
    expect(
      tree.root
        .findByType(ActiveFilterChips)
        .findAll((node) => (node.type as unknown) === "Pressable"),
    ).toHaveLength(0);

    const filters = tree.root.find(
      (node) =>
        node.props.accessibilityLabel === "Filters" &&
        typeof node.props.onPress === "function",
    );
    act(() => filters.props.onPress());
    expect(present).toHaveBeenCalledTimes(1);
  });
});

describe("Documents pull-to-refresh (#3385)", () => {
  it("refreshes the folders and the documents list on a pull (#3385)", async () => {
    const tree = render();
    const control = tree.root.find((node) => node.props.refreshControl != null)
      .props.refreshControl as React.ReactElement<{
      refresh: () => Promise<unknown>;
    }>;

    await act(async () => {
      await control.props.refresh();
    });
    expect(refetchFolders).toHaveBeenCalledWith({ cancelRefetch: true });
    expect(refetchDocuments).toHaveBeenCalledWith({ cancelRefetch: true });
  });
});

describe("Documents search, filters, sort and delete, as web's (#3938)", () => {
  const LIBRARY = [
    {
      id: "d-1",
      title: "Chapter bylaws",
      folder: "Governance",
      uploaded_by: "u-ryan",
      created_at: "2026-08-12T14:00:00.000Z",
    },
    {
      id: "d-2",
      title: "Budget FY2026",
      folder: "Finance",
      document_type: "Spreadsheet",
      uploaded_by: "u-ana",
      created_at: "2026-10-01T14:00:00.000Z",
    },
    {
      id: "d-3",
      title: "Alumni mixer flyer",
      uploaded_by: "u-ana",
      created_at: "2026-09-01T14:00:00.000Z",
    },
  ];

  const rowLabels = (tree: ReactTestRenderer) =>
    listRows(tree).map((row) => row.props.label as string);
  const byLabel = (tree: ReactTestRenderer, label: string) =>
    tree.root.find(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof (
          node.props.onSelect ??
          node.props.onChangeText ??
          node.props.onPress
        ) === "function",
    );
  const optionLabels = (tree: ReactTestRenderer, key: string) =>
    filterRow(tree, key)!.options.map((option) => option.label);
  // The applied filters under the search (#5569), by their spoken names.
  const appliedChips = (tree: ReactTestRenderer) =>
    tree.root
      .findByType(ActiveFilterChips)
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          typeof node.props.accessibilityLabel === "string",
      )
      .map((node) => node.props.accessibilityLabel as string);

  function loaded() {
    documentRows = LIBRARY;
    names = { "u-ryan": "Ryan Castellano", "u-ana": "Ana Ruiz" };
    return render();
  }

  it("reads the whole library once and orders it Name A–Z, as web does", () => {
    const tree = loaded();
    expect(rowLabels(tree)).toEqual([
      "Alumni mixer flyer",
      "Budget FY2026",
      "Chapter bylaws",
    ]);
    // The whole library with its minutes rows (#5949), unnarrowed on the
    // wire: no `search`, no `folder`.
    expect(documentsArgs.length).toBeGreaterThan(0);
    expect(
      documentsArgs.every(
        (args) => JSON.stringify(args) === JSON.stringify([{ minutes: true }]),
      ),
    ).toBe(true);
    act(() => byLabel(tree, "Search documents").props.onChangeText("budget"));
    expect(
      documentsArgs.every(
        (args) => JSON.stringify(args) === JSON.stringify([{ minutes: true }]),
      ),
    ).toBe(true);
    act(() => byLabel(tree, "Search documents").props.onChangeText(""));
    expect(screenText(tree)).toContain(
      "Uploaded October 1 by Ana Ruiz · Finance · Spreadsheet",
    );
  });

  it("forgives a typo and searches the uploader's name, on the device", () => {
    const tree = loaded();
    act(() => byLabel(tree, "Search documents").props.onChangeText("bylaw"));
    expect(rowLabels(tree)).toEqual(["Chapter bylaws"]);

    act(() => byLabel(tree, "Search documents").props.onChangeText("budgte"));
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);

    act(() => byLabel(tree, "Search documents").props.onChangeText("ana"));
    expect(rowLabels(tree)).toEqual(["Alumni mixer flyer", "Budget FY2026"]);
  });

  it("lists web's Filter menu in its order, Folder first and Sort apart", () => {
    folderRows = [{ id: "f1", name: "Finance", sort_order: 0 }];
    const tree = loaded();
    const rows = tree.root.findByType(FilterSheet).props.filters as {
      label: string;
      isSort?: boolean;
    }[];
    expect(rows.map((row) => row.label)).toEqual([
      "Folder",
      "Uploaded by",
      "Date added",
      "File type",
      "Pinned and starred",
      "Sort",
    ]);
    expect(rows.at(-1)!.isSort).toBe(true);
    expect(tree.root.findByType(FilterSheet).props.showLabel).toBe(
      "Show 3 documents",
    );
  });

  it("sorts and filters from the one sheet, each filter shown as a removable chip", () => {
    const tree = loaded();
    pick(tree, "sort", "newest");
    expect(rowLabels(tree)).toEqual([
      "Budget FY2026",
      "Alumni mixer flyer",
      "Chapter bylaws",
    ]);
    // An order is no filter: nothing counted, no chip.
    expect(byLabel(tree, "Filters")).toBeDefined();
    expect(appliedChips(tree)).toEqual([]);

    pick(tree, "uploader", "u-ryan");
    expect(rowLabels(tree)).toEqual(["Chapter bylaws"]);
    expect(byLabel(tree, "Filters, 1 on").props.label).toBe("Filters · 1");
    expect(appliedChips(tree)).toEqual([
      "Remove filter Uploaded by: Ryan Castellano",
    ]);
    expect(tree.root.findByType(FilterSheet).props.showLabel).toBe(
      "Show 1 document",
    );

    // Taking the chip off leaves the order and what was typed.
    act(() => byLabel(tree, "Search documents").props.onChangeText("c"));
    act(() =>
      byLabel(
        tree,
        "Remove filter Uploaded by: Ryan Castellano",
      ).props.onPress(),
    );
    expect(byLabel(tree, "Search documents").props.value).toBe("c");
    expect(filterRow(tree, "sort")!.value).toBe("newest");
    act(() => byLabel(tree, "Search documents").props.onChangeText(""));
    expect(rowLabels(tree)).toHaveLength(3);
    expect(appliedChips(tree)).toEqual([]);
  });

  it("names a date pick on its chip", () => {
    const tree = loaded();
    pick(tree, "date", "30d");
    expect(appliedChips(tree)).toEqual([
      "Remove filter Date added: Last 30 days",
    ]);
    expect(filterRow(tree, "date")!.value).toBe("30d");
  });

  it("filters by file type, from the declared type or the stored name", () => {
    documentRows = [
      { ...LIBRARY[0], content_type: "application/pdf" },
      {
        ...LIBRARY[1],
        content_type: null,
        storage_path: "chapters/c/documents/x/budget.xlsx",
      },
      LIBRARY[2],
    ];
    names = { "u-ryan": "Ryan Castellano", "u-ana": "Ana Ruiz" };
    const tree = render();
    expect(optionLabels(tree, "kind")).toEqual([
      "Any type",
      "PDF",
      "Spreadsheet",
      "Other",
    ]);

    pick(tree, "kind", "spreadsheet");
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);
    expect(appliedChips(tree)).toEqual([
      "Remove filter File type: Spreadsheet",
    ]);

    pick(tree, "kind", null);
    expect(appliedChips(tree)).toEqual([]);
    act(() => byLabel(tree, "Search documents").props.onChangeText("pdf"));
    expect(rowLabels(tree)).toEqual(["Chapter bylaws"]);
  });

  it("offers This semester only once the archives have loaded", () => {
    semesterRows = undefined;
    const tree = loaded();
    expect(optionLabels(tree, "date")).toEqual(["Any time", "Last 30 days"]);

    semesterRows = [
      { end_date: "2026-08-31", created_at: "2026-09-01T00:00:00Z" },
    ];
    const later = loaded();
    pick(later, "date", "semester");
    expect(rowLabels(later)).toEqual(["Alumni mixer flyer", "Budget FY2026"]);
  });

  it("says a filter matched nothing and clears it", () => {
    const tree = loaded();
    pick(tree, "uploader", "u-ryan");
    act(() => byLabel(tree, "Search documents").props.onChangeText("budget"));
    const note = tree.root.findByType(InlineNote);
    expect(screenText(tree)).toContain("No documents match “budget”.");
    expect(note.props.action.label).toBe("Clear filters");
    act(() => note.props.action.onPress());
    expect(rowLabels(tree)).toHaveLength(3);
  });

  it("deletes from the long-press sheet, after a confirm, for chapter_docs:manage only", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const member = loaded();
    // A member's long press opens Star only (#3934): no Delete in the sheet.
    expect(member.root.findByType(DocumentActionsSheet).props.canManage).toBe(
      false,
    );

    permissions = ["chapter_docs:manage"];
    const officer = loaded();
    const bylaws = () =>
      listRows(officer).find((row) => row.props.label === "Chapter bylaws")!;
    expect(bylaws().props.longPressLabel).toBe("Star, pin, rename or delete");

    act(() => bylaws().props.onLongPress());
    const sheet = officer.root.findByType(DocumentActionsSheet);
    expect(sheet.props.target).toMatchObject({
      kind: "document",
      id: "d-1",
      name: "Chapter bylaws",
    });
    act(() => sheet.props.onDelete(sheet.props.target));
    expect(alert).toHaveBeenCalledTimes(1);
    const [title, , buttons] = alert.mock.calls[0]!;
    expect(title).toBe("Delete Chapter bylaws?");
    expect(deleteDocument).not.toHaveBeenCalled();

    let finish!: () => void;
    deleteDocument.mockImplementation(
      () =>
        new Promise<undefined>(
          (resolve) => (finish = () => resolve(undefined)),
        ),
    );
    const confirm = buttons!.find((button) => button.style === "destructive")!;
    act(() => confirm.onPress!());
    expect(deleteDocument).toHaveBeenCalledWith("d-1");
    expect(bylaws().props.busy).toBe(true);
    await act(async () => finish());
    // Gone at once, not left pressable until the library re-reads.
    expect(rowLabels(officer)).not.toContain("Chapter bylaws");
    alert.mockRestore();
  });

  it("says so when a delete fails", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
    permissions = ["chapter_docs:manage"];
    deleteDocument.mockRejectedValue(new Error("nope"));
    const tree = loaded();
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === "Budget FY2026")!
        .props.onLongPress(),
    );
    const sheet = tree.root.findByType(DocumentActionsSheet);
    act(() => sheet.props.onDelete(sheet.props.target));
    const buttons = alert.mock.calls[0]![2]!;
    await act(async () => {
      buttons.find((button) => button.style === "destructive")!.onPress!();
    });
    expect(screenText(tree)).toContain(
      "Couldn't delete “Budget FY2026”. Try again in a moment.",
    );
    alert.mockRestore();
  });
});

describe("Documents pinned and starred (#3934)", () => {
  const LIBRARY = [
    {
      id: "d-1",
      title: "Chapter bylaws",
      folder: "Governance",
      created_at: "2026-08-12T14:00:00.000Z",
      pinned_at: "2026-11-11T00:00:00.000Z",
    },
    {
      id: "d-2",
      title: "Budget FY2026",
      folder: "Finance",
      created_at: "2026-10-01T14:00:00.000Z",
    },
    {
      id: "d-3",
      title: "Alumni mixer flyer",
      created_at: "2026-09-01T14:00:00.000Z",
    },
  ];
  const FOLDERS = [
    { id: "f-1", name: "Finance", sort_order: 0 },
    { id: "f-2", name: "Governance", sort_order: 1 },
    {
      id: "f-3",
      name: "Rush",
      sort_order: 2,
      pinned_at: "2026-11-11T00:00:00.000Z",
    },
  ];

  function loaded() {
    documentRows = LIBRARY;
    folderRows = FOLDERS;
    starRows = { folder_ids: ["f-2"], document_ids: ["d-2"] };
    return render();
  }

  const rowLabels = (tree: ReactTestRenderer) =>
    listRows(tree).map((row) => row.props.label as string);

  it("lists the Folder row's folders pinned, then starred, then the rest", () => {
    expect(optionLabelsOf(loaded(), "folder")).toEqual([
      "All folders",
      "Rush",
      "Governance",
      "Finance",
    ]);
  });

  it("draws PINNED and STARRED cards above All, folders and files together", () => {
    const tree = loaded();
    const cards = tree.root.findByType(MarkedCards);
    const names = (
      items: {
        kind: string;
        folder?: { name: string };
        doc?: { title: string };
      }[],
    ) =>
      items.map((item) =>
        item.kind === "folder" ? item.folder!.name : item.doc!.title,
      );
    expect(names(cards.props.pinned)).toEqual(["Rush", "Chapter bylaws"]);
    expect(names(cards.props.starred)).toEqual(["Governance", "Budget FY2026"]);
    expect(screenText(tree)).toContain("Pinned");
    expect(screenText(tree)).toContain("Folder · 0 files");
    // The list below keeps its own order on All.
    expect(rowLabels(tree)).toEqual([
      "Alumni mixer flyer",
      "Budget FY2026",
      "Chapter bylaws",
    ]);
  });

  it("filters to Pinned, Starred or either from the sheet, with the search (#4290)", () => {
    const tree = loaded();
    expect(optionLabelsOf(tree, "marks")).toEqual([
      "Any file",
      "Pinned",
      "Starred",
      "Pinned or starred",
    ]);

    pick(tree, "marks", "starred");
    // Any filter swaps the cards for the list, the tiers leading it.
    expect(tree.root.findAllByType(MarkedCards)).toHaveLength(0);
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);

    pick(tree, "marks", "either");
    expect(rowLabels(tree)).toEqual(["Chapter bylaws", "Budget FY2026"]);

    pick(tree, "marks", "pinned");
    expect(rowLabels(tree)).toEqual(["Chapter bylaws"]);

    // With the search: nothing pinned matches "budget".
    act(() =>
      tree.root
        .find(
          (node) =>
            node.props.accessibilityLabel === "Search documents" &&
            typeof node.props.onChangeText === "function",
        )
        .props.onChangeText("budget"),
    );
    expect(rowLabels(tree)).toEqual([]);
    // The way out clears the search and the Pinned filter.
    const clear = tree.root.find(
      (node) =>
        node.props.action?.label === "Clear filters" &&
        typeof node.props.action?.onPress === "function",
    );
    act(() => clear.props.action.onPress());
    expect(filterRow(tree, "marks")!.value).toBe(
      filterRow(tree, "marks")!.anyValue,
    );
    expect(rowLabels(tree)).toEqual([
      "Alumni mixer flyer",
      "Budget FY2026",
      "Chapter bylaws",
    ]);
  });

  it("keeps a file unstarred from the sheet under Starred until the filter changes (#4290)", async () => {
    const tree = loaded();
    pick(tree, "marks", "starred");
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);

    const row = listRows(tree).find((r) => r.props.label === "Budget FY2026")!;
    act(() => row.props.onLongPress());
    starRows = { folder_ids: ["f-2"], document_ids: [] };
    const sheet = () => tree.root.findByType(DocumentActionsSheet);
    await act(async () => sheet().props.onToggleStar(sheet().props.target));
    act(() => tree.update(screen()));
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);

    pick(tree, "marks", null);
    pick(tree, "marks", "starred");
    expect(rowLabels(tree)).toEqual([]);
  });

  it("leads a folder's or a search's list with pinned, then starred files, instead of cards", () => {
    documentRows = [
      ...LIBRARY,
      {
        id: "d-4",
        title: "Chapter budget",
        created_at: "2026-09-02T14:00:00.000Z",
      },
    ];
    folderRows = FOLDERS;
    starRows = { folder_ids: ["f-2"], document_ids: ["d-2"] };
    const tree = render();
    act(() => tree.root.findByType(MarkedCards).props.onOpenFolder("Finance"));
    expect(tree.root.findAllByType(MarkedCards)).toHaveLength(0);
    expect(rowLabels(tree)).toEqual(["Budget FY2026"]);

    pick(tree, "folder", null);
    act(() =>
      tree.root
        .findAll(
          (node) =>
            node.props.accessibilityLabel === "Search documents" &&
            typeof node.props.onChangeText === "function",
        )[0]!
        .props.onChangeText("chapter"),
    );
    expect(tree.root.findAllByType(MarkedCards)).toHaveLength(0);
    // Name A–Z would put "Chapter budget" first; the pin leads instead.
    expect(rowLabels(tree)).toEqual(["Chapter bylaws", "Chapter budget"]);
  });

  it("opens the Star and Pin sheet from an open folder's heading ⋯", () => {
    permissions = ["chapter_docs:manage"];
    const tree = loaded();
    const more = () =>
      tree.root.findAll(
        (node) =>
          node.props.accessibilityLabel === "Rush actions" &&
          typeof node.props.onPress === "function",
      );
    // On All there is no folder to act on.
    expect(more()).toHaveLength(0);
    pick(tree, "folder", "Rush");
    expect(screenText(tree)).toContain("Rush");
    act(() => more()[0]!.props.onPress());
    expect(present).toHaveBeenCalled();
    const sheet = tree.root.findByType(DocumentActionsSheet);
    expect(sheet.props.target).toEqual({
      kind: "folder",
      id: "f-3",
      name: "Rush",
      pinned: true,
      starred: false,
    });
    expect(sheet.props.canManage).toBe(true);
  });

  it("stars and pins from the sheet", async () => {
    permissions = ["chapter_docs:manage"];
    const tree = loaded();
    const sheet = () => tree.root.findByType(DocumentActionsSheet);
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === "Alumni mixer flyer")!
        .props.onLongPress(),
    );
    await act(async () => sheet().props.onToggleStar(sheet().props.target));
    expect(setStar).toHaveBeenCalledWith({
      target: { kind: "document", id: "d-3" },
      starred: true,
    });

    await act(async () => sheet().props.onTogglePin(sheet().props.target));
    expect(setPin).toHaveBeenCalledWith({
      target: { kind: "document", id: "d-3" },
      pinned: true,
    });
  });

  it("says so when a star or a pin fails", async () => {
    permissions = ["chapter_docs:manage"];
    const tree = loaded();
    const sheet = () => tree.root.findByType(DocumentActionsSheet);
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === "Alumni mixer flyer")!
        .props.onLongPress(),
    );
    setStar.mockRejectedValueOnce(new Error("nope"));
    await act(async () => sheet().props.onToggleStar(sheet().props.target));
    expect(screenText(tree)).toContain(
      "Couldn't star “Alumni mixer flyer”. Try again in a moment.",
    );

    setPin.mockRejectedValueOnce(new Error("nope"));
    await act(async () => sheet().props.onTogglePin(sheet().props.target));
    expect(screenText(tree)).toContain(
      "Couldn't pin “Alumni mixer flyer”. Try again in a moment.",
    );
  });

  it("marks a pinned or starred row for a screen reader", () => {
    const tree = loaded();
    const row = (label: string) =>
      listRows(tree).find((entry) => entry.props.label === label)!;
    expect(row("Chapter bylaws").props.accessibilityValue).toBe(
      "Pinned for the chapter",
    );
    expect(row("Budget FY2026").props.accessibilityValue).toBe("Starred");
    expect(row("Alumni mixer flyer").props.accessibilityValue).toBeUndefined();
  });

  const card = (tree: ReactTestRenderer, title: string) =>
    tree.root
      .findByType(MarkedCards)
      .findAllByType(PressableRow)
      .find((entry) => entry.props.accessibilityLabel === title)!;

  it("names a card's long press for what the viewer may do, and fires it", () => {
    const member = loaded();
    const memberCard = card(member, "Rush");
    expect(memberCard.props.accessibilityActions).toEqual([
      { name: "longpress", label: "Star or unstar" },
    ]);
    act(() =>
      memberCard.props.onAccessibilityAction({
        nativeEvent: { actionName: "longpress" },
      }),
    );
    expect(member.root.findByType(DocumentActionsSheet).props.target).toEqual(
      expect.objectContaining({ kind: "folder", id: "f-3" }),
    );

    permissions = ["chapter_docs:manage"];
    const officer = loaded();
    expect(card(officer, "Chapter bylaws").props.accessibilityActions).toEqual([
      { name: "longpress", label: "Star, pin, rename, move or delete" },
    ]);
  });

  it("takes no press on a card whose file is being deleted", async () => {
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
    permissions = ["chapter_docs:manage"];
    deleteDocument.mockImplementation(() => new Promise(() => {}));
    const tree = loaded();
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === "Chapter bylaws")!
        .props.onLongPress(),
    );
    const sheet = tree.root.findByType(DocumentActionsSheet);
    act(() => sheet.props.onDelete(sheet.props.target));
    const confirm = alert.mock.calls[0]![2]!.find(
      (button) => button.style === "destructive",
    )!;
    act(() => confirm.onPress!());

    const bylaws = card(tree, "Chapter bylaws");
    expect(bylaws.props.disabled).toBe(true);
    expect(bylaws.props.onLongPress).toBeUndefined();
    expect(bylaws.props.accessibilityActions).toBeUndefined();
    alert.mockRestore();
  });

  it("says when the stars couldn't be read", () => {
    starsFailed = true;
    documentRows = LIBRARY;
    folderRows = FOLDERS;
    expect(screenText(render())).toContain(
      "Couldn't load your stars. Pull down to try again.",
    );
  });
});

/**
 * #4175: List or Grid, its switch on the title row and kept on this phone.
 * Grid lays the same rows out two to a line as tiles that take the row's tap
 * and long press, so the layout changes nothing a member can do.
 */
describe("Documents folder tree (#5337)", () => {
  // A synced Drive tree, named by path as Drive sync names its folders.
  const FOLDERS = [
    { id: "t-1", name: "Town in Fiji", sort_order: 0 },
    { id: "t-2", name: "Town in Fiji / Rush", sort_order: 1 },
    { id: "t-3", name: "Town in Fiji / Rush / 2024", sort_order: 2 },
    { id: "t-4", name: "Town in Fiji / Rush / 2025", sort_order: 3 },
    { id: "t-5", name: "Town in Fiji / Formal", sort_order: 4 },
    { id: "t-6", name: "Bylaws", sort_order: 5 },
  ];
  const LIBRARY = [
    {
      id: "d-1",
      title: "2024 flyer",
      folder: "Town in Fiji / Rush / 2024",
      created_at: "2026-08-12T14:00:00.000Z",
    },
    {
      id: "d-2",
      title: "Rush schedule",
      folder: "Town in Fiji / Rush",
      created_at: "2026-08-13T14:00:00.000Z",
    },
  ];

  function loaded() {
    documentRows = LIBRARY;
    folderRows = FOLDERS;
    starRows = { folder_ids: [], document_ids: [] };
    return render();
  }
  const rowLabels = (tree: ReactTestRenderer) =>
    listRows(tree).map((row) => row.props.label as string);

  // #5569: the Folder row lists the tree in its order by whole name, so a
  // deep folder reads where it lives and its search finds any part of it.
  it("lists every folder by its whole name, each under the one it sits in", () => {
    expect(optionLabelsOf(loaded(), "folder")).toEqual([
      "All folders",
      "Town in Fiji",
      "Town in Fiji / Rush",
      "Town in Fiji / Rush / 2024",
      "Town in Fiji / Rush / 2025",
      "Town in Fiji / Formal",
      "Bylaws",
    ]);
  });

  it("lists a folder's own files, not its folders', and names it over the list", () => {
    const tree = loaded();
    pick(tree, "folder", "Town in Fiji / Rush");
    expect(rowLabels(tree)).toEqual(["Rush schedule"]);
    expect(screenText(tree)).toContain("Town in Fiji / Rush");
    expect(appliedChipNames(tree)).toEqual([
      "Remove filter Folder: Town in Fiji / Rush",
    ]);
    act(() =>
      tree.root
        .find(
          (node) =>
            node.props.accessibilityLabel ===
              "Remove filter Folder: Town in Fiji / Rush" &&
            typeof node.props.onPress === "function",
        )
        .props.onPress(),
    );
    expect(rowLabels(tree)).toEqual(["2024 flyer", "Rush schedule"]);
    expect(screenText(tree)).toContain("All documents");
  });

  it("keeps a folder that went away while open named, and takes it off", () => {
    const tree = loaded();
    pick(tree, "folder", "Town in Fiji / Rush");
    // An officer renames it on web; the folders re-read without it.
    folderRows = FOLDERS.filter((entry) => entry.id !== "t-2");
    act(() => tree.update(screen()));
    expect(appliedChipNames(tree)).toEqual([
      "Remove filter Folder: Town in Fiji / Rush",
    ]);
    // The last folder gone too: the row stays, so the filter can come off.
    folderRows = [];
    act(() => tree.update(screen()));
    expect(optionLabelsOf(tree, "folder")).toEqual([
      "All folders",
      "Town in Fiji / Rush",
    ]);
    pick(tree, "folder", null);
    expect(rowLabels(tree)).toEqual(["2024 flyer", "Rush schedule"]);
    expect(filterRow(tree, "folder")).toBeUndefined();
  });

  it("opens a new chapter on All, not on the folder left open in the last", () => {
    const tree = loaded();
    pick(tree, "folder", "Town in Fiji / Rush");
    chapterId = "chapter-b";
    act(() => tree.update(screen()));
    expect(screenText(tree)).toContain("All documents");
    expect(appliedChipNames(tree)).toEqual([]);
  });

  it("locks an open folder not everyone can see, on its heading", () => {
    documentRows = LIBRARY;
    folderRows = FOLDERS.map((entry) =>
      entry.id === "t-6" ? { ...entry, who_can_see: ["tier:t-1"] } : entry,
    );
    const tree = render();
    const locks = () =>
      tree.root.findAll((node) => node.props.testID === "document-limited");
    expect(locks()).toHaveLength(0);
    pick(tree, "folder", "Bylaws");
    expect(locks()).toHaveLength(1);
    expect(
      tree.root.findAll(
        (node) =>
          node.props.accessible === true &&
          node.props.accessibilityLabel === "Not everyone can see this",
      ),
    ).toHaveLength(1);
    pick(tree, "folder", "Town in Fiji");
    expect(locks()).toHaveLength(0);
  });

  it("names where a pinned folder lives on its card", () => {
    documentRows = LIBRARY;
    folderRows = FOLDERS.map((entry) =>
      entry.id === "t-3"
        ? { ...entry, pinned_at: "2026-11-17T00:00:00.000Z" }
        : entry,
    );
    starRows = { folder_ids: [], document_ids: [] };
    const tree = render();
    expect(optionLabelsOf(tree, "folder")[1]).toBe(
      "Town in Fiji / Rush / 2024",
    );
    expect(screenText(tree)).toContain("In Town in Fiji / Rush · 1 file");
  });
});

describe("Documents locks beyond the list (#5216)", () => {
  const locks = (node: { findAll: ReactTestRenderer["root"]["findAll"] }) =>
    node.findAll((child) => child.props.testID === "document-limited").length;

  const limitedLibrary = () => {
    folderRows = [
      {
        id: "f1",
        name: "Exec",
        sort_order: 0,
        who_can_see: ["tier:t-1"],
        pinned_at: "2026-10-01T12:00:00Z",
      },
      { id: "f2", name: "Rush", sort_order: 1 },
    ];
    documentRows = [
      {
        id: "d1",
        title: "Budget",
        folder: "Exec",
        created_at: "2026-10-03T12:00:00Z",
        pinned_at: "2026-10-03T12:00:00Z",
      },
      {
        id: "d2",
        title: "Schedule",
        folder: "Rush",
        created_at: "2026-10-01T12:00:00Z",
        pinned_at: "2026-10-03T12:00:00Z",
      },
    ];
  };

  it("locks a limited Pinned card, folder or file", () => {
    limitedLibrary();
    const tree = render();
    const cards = tree.root
      .findByType(MarkedCards)
      .findAll(
        (node) =>
          (node.type as unknown) === "Pressable" &&
          typeof node.props.accessibilityLabel === "string",
      );
    const limited = cards
      .filter((card) => locks(card) > 0)
      .map((card) => card.props.accessibilityValue?.text);
    expect(limited).toEqual([
      "Not everyone can see this",
      "Not everyone can see this",
    ]);
    expect(cards.length).toBe(3);
  });
});

/**
 * A meeting's posted minutes, filed as a row with no file (#5949): it wears
 * the minutes glyph, reads as minutes, opens the minutes screen and never
 * the share sheet, and offers no Delete. `/minutes` and a minutes screen's
 * way back open s12 on the Minutes file type (`type=minutes`).
 */
describe("Documents with minutes filed in it (#5949)", () => {
  const MINUTES = {
    id: "d-m",
    title: "Chapter meeting",
    folder: "Minutes",
    document_type: "Minutes",
    uploaded_by: null,
    storage_path: null,
    created_at: "2026-11-04T02:00:00.000Z",
    meeting_id: "m-1",
    minutes: {
      meeting_id: "m-1",
      event_name: "Chapter meeting",
      event_start_time: "2026-11-03T23:00:00.000Z",
      meeting_type: "chapter",
      other_label: null,
      decision_count: 3,
      action_item_count: 0,
      recorded: true,
      gist: "Formal moved to April",
    },
  };
  const FILE = {
    id: "d-1",
    title: "Bylaws",
    folder: "Governance",
    created_at: "2026-10-02T12:00:00Z",
    storage_path: "c/d1/bylaws.pdf",
  };
  const row = (tree: ReactTestRenderer, label: string) =>
    listRows(tree).find((entry) => entry.props.label === label)!;
  const labels = (tree: ReactTestRenderer) =>
    listRows(tree).map((entry) => entry.props.label);
  const params = vi.mocked(useLocalSearchParams);

  beforeEach(() => {
    vi.mocked(useRouter().push).mockClear();
  });
  afterEach(() => {
    params.mockReturnValue({});
  });

  // The route's wiring into the hand-off (3C13, #7305): an arrival from
  // outside on the Minutes view goes to the new Resources' Minutes; one from
  // inside the app never hands off.
  it("hands an outside arrival on `type=minutes` to the new Resources' Minutes", () => {
    handoffCalls.length = 0;
    params.mockReturnValue({ type: "minutes", from: "link" });
    render();
    expect(handoffCalls.at(-1)).toEqual({
      handoff: { path: "/x/resources?type=minutes", subject: null },
      byLink: true,
    });
    handoffCalls.length = 0;
    params.mockReturnValue({ type: "minutes" });
    render();
    expect(handoffCalls.at(-1)?.byLink).toBe(false);
  });

  it("opens the minutes on a tap, never the download or the share sheet", async () => {
    documentRows = [MINUTES, FILE];
    const tree = render();
    await act(async () => {
      row(tree, "Chapter meeting").props.onPress();
    });
    expect(useRouter().push).toHaveBeenCalledWith({
      pathname: "/minutes-details",
      params: { id: "m-1" },
    });
    expect(download).not.toHaveBeenCalled();
    expect(shareDocument).not.toHaveBeenCalled();
  });

  it("opens the minutes from a Pinned card too", async () => {
    documentRows = [
      { ...MINUTES, pinned_at: "2026-11-11T00:00:00.000Z" },
      FILE,
    ];
    const tree = render();
    const pinned = tree.root
      .findByType(MarkedCards)
      .findAllByType(PressableRow)
      .find((entry) => entry.props.accessibilityLabel === "Chapter meeting")!;
    await act(async () => pinned.props.onPress());
    expect(useRouter().push).toHaveBeenCalledTimes(1);
    expect(download).not.toHaveBeenCalled();
  });

  it("reads the day the meeting met, its folder and what the minutes hold, and says it is minutes", () => {
    documentRows = [MINUTES];
    // The chapter's Minutes folder is in everyone's list (`chapter-docs.md`).
    folderRows = [{ id: "f-m", name: "Minutes" }];
    const tree = render();
    const minutes = row(tree, "Chapter meeting");
    expect(minutes.props.description).toMatch(
      / · Minutes · Recorded · 3 decisions$/,
    );
    expect(minutes.props.description).not.toContain("Uploaded");
    expect(minutes.props.accessibilityValue).toBe("Meeting minutes");
    expect(minutes.props.accessibilityHint).toBe(
      "Formal moved to April. Opens the minutes.",
    );
  });

  it("leads a minutes row with the minutes glyph and a file with the file glyph", () => {
    documentRows = [MINUTES, FILE];
    const tree = render();
    expect(
      row(tree, "Chapter meeting").findAllByType(MinutesGlyph),
    ).toHaveLength(1);
    expect(
      row(tree, "Chapter meeting").findAllByType(DocumentsGlyph),
    ).toHaveLength(0);
    expect(row(tree, "Bylaws").findAllByType(MinutesGlyph)).toHaveLength(0);
    expect(row(tree, "Bylaws").findAllByType(DocumentsGlyph)).toHaveLength(1);
  });

  it("offers Star and Pin on a minutes row's long press, and no Delete", () => {
    permissions = ["chapter_docs:manage"];
    documentRows = [MINUTES];
    const tree = render();
    act(() => row(tree, "Chapter meeting").props.onLongPress());
    expect(
      tree.root.findByType(DocumentActionsSheet).props.target,
    ).toMatchObject({ kind: "document", id: "d-m", minutes: true });
  });

  it("opens on the Minutes file type when asked to, and not otherwise", () => {
    params.mockReturnValue({ type: "minutes" });
    documentRows = [MINUTES, FILE];
    const tree = render();
    expect(labels(tree)).toEqual(["Chapter meeting"]);
    params.mockReturnValue({});
    const plain = render();
    expect(labels(plain)).toEqual(["Bylaws", "Chapter meeting"]);
  });

  it("says what will be filed on the Minutes type, not that a filter missed (#6281)", () => {
    params.mockReturnValue({ type: "minutes" });
    documentRows = [FILE];
    const tree = render();
    const empty = tree.root.findByType(PlaceEmptyState);
    expect(empty.props.title).toBe(MINUTES_EMPTY_COPY.title);
    expect(empty.props.body).toBe(MINUTES_EMPTY_COPY.body);
    expect(empty.props.hue).toBe(EMPTY_STATE_HUE.minutes);
    expect(empty.findAllByType(MinutesGlyph)).toHaveLength(1);
    expect(screenText(tree)).not.toContain("No documents match");
    params.mockReturnValue({});
  });

  it("offers New minutes on the empty Minutes type to a member who records minutes", () => {
    params.mockReturnValue({ type: "minutes" });
    permissions = ["meetings:record"];
    documentRows = [];
    const tree = render();
    const action = tree.root.findByType(PlaceEmptyState).props.action;
    expect(action.label).toBe("New minutes");
    act(() => action.onPress());
    expect(newMinutes).toHaveBeenCalledTimes(1);
    params.mockReturnValue({});
  });

  it("offers no New minutes to a member who can't record minutes", () => {
    params.mockReturnValue({ type: "minutes" });
    permissions = ["chapter_docs:upload"];
    documentRows = [];
    const tree = render();
    expect(tree.root.findByType(PlaceEmptyState).props.action).toBeUndefined();
    expect(screenText(tree)).not.toContain("New minutes");
    params.mockReturnValue({});
  });

  it("keeps Minutes with another filter that matches nothing to one line", () => {
    params.mockReturnValue({ type: "minutes" });
    permissions = ["meetings:record"];
    documentRows = [MINUTES];
    const tree = render();
    pick(tree, "marks", "starred");
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    expect(screenText(tree)).toContain("No documents match these filters.");
    params.mockReturnValue({});
  });

  it("keeps Minutes inside a folder with none in it to one line", () => {
    params.mockReturnValue({ type: "minutes" });
    permissions = ["meetings:record"];
    folderRows = [{ id: "f-g", name: "Governance", sort_order: 0 }];
    documentRows = [FILE];
    const tree = render();
    pick(tree, "folder", "Governance");
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    expect(screenText(tree)).toContain("Nothing in Governance matches");
    params.mockReturnValue({});
  });

  it("keeps a search miss on the Minutes type to one line", () => {
    params.mockReturnValue({ type: "minutes" });
    permissions = ["meetings:record"];
    documentRows = [MINUTES];
    const tree = render();
    act(() => tree.root.findByType(SearchField).props.onChangeText("zzz"));
    expect(tree.root.findAllByType(PlaceEmptyState)).toHaveLength(0);
    expect(screenText(tree)).toContain("No documents match");
    params.mockReturnValue({});
  });

  it("is titled Resources, as the You row and web's page are", () => {
    const tree = render();
    expect(screenText(tree)).toContain("Resources");
  });
});

describe("Documents with a Google Drive folder (#5583)", () => {
  const connection = {
    folder_id: "drive-rush",
    folder_name: "Rush",
    folder_url: "https://drive.google.com/drive/folders/drive-rush",
    status: "active",
    last_synced_at: null,
    synced_count: 4,
    skipped_count: 0,
    folders_left_out: 0,
    syncing: false,
    who_can_see: null,
  };
  const driveRow = (tree: ReactTestRenderer) =>
    tree.root.findAllByType(DriveFolderRow)[0];

  it("shows the Drive row over the synced folder an officer opens", () => {
    permissions = ["chapter_docs:manage"];
    driveStatus = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    folderRows = [
      { id: "f-1", name: "Bylaws", sort_order: 0 },
      { id: "f-2", name: "Rush", sort_order: 1, drive_folder_id: "drive-rush" },
    ];
    const tree = render();
    // At the top the officer can open the folder itself, so no row there.
    expect(driveRow(tree)?.props.folder).toBeUndefined();
    pick(tree, "folder", "Rush");
    expect(driveRow(tree)!.props.folder).toMatchObject({
      name: "Rush",
      drive_folder_id: "drive-rush",
    });
    expect(screenText(tree)).toContain("Not synced yet · 4 files");
  });

  it("keeps the row at the top for an officer who can't open the folder", () => {
    permissions = ["chapter_docs:manage"];
    driveStatus = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    folderRows = [{ id: "f-1", name: "Bylaws", sort_order: 0 }];
    const tree = render();
    expect(driveRow(tree)!.props.folder).toEqual({
      name: "Rush",
      drive_folder_id: "drive-rush",
    });
  });

  it("shows a member no Drive row", () => {
    permissions = ["chapter_docs:upload"];
    driveStatus = {
      available: true,
      service_account_email: null,
      picker: null,
      connection,
    };
    const tree = render();
    expect(driveRow(tree)).toBeUndefined();
  });
});

describe("a long library (#6088)", () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: `d${i}`,
      title: `Doc ${String(i).padStart(3, "0")}`,
      created_at: new Date(Date.UTC(2026, 9, 1) - i * 60_000).toISOString(),
    }));

  // The shell's scroll view: the one carrying the handler `useScreenScroll`
  // spreads, which reports to the screen's scroll watch.
  const scrollTo = (tree: ReactTestRenderer, y: number, content: number) => {
    const [view] = tree.root.findAll(
      (node) =>
        typeof node.props.onScroll === "function" &&
        typeof node.props.onContentSizeChange === "function",
    );
    act(() => {
      view!.props.onScroll({
        nativeEvent: {
          contentOffset: { x: 0, y },
          layoutMeasurement: { width: 400, height: 800 },
          contentSize: { width: 400, height: content },
        },
      });
    });
  };

  it("mounts one page of rows, not one per file, and draws more near the end", () => {
    documentRows = many(400);
    const tree = render();

    expect(listRows(tree)).toHaveLength(RENDER_WINDOW.first);

    // Near the top: nothing more yet.
    scrollTo(tree, 0, 4000);
    expect(listRows(tree)).toHaveLength(RENDER_WINDOW.first);

    scrollTo(tree, 3000, 4000);
    expect(listRows(tree)).toHaveLength(
      RENDER_WINDOW.first + RENDER_WINDOW.step,
    );
  });

  it("grows again after a new search starts the list over at the same height", () => {
    documentRows = many(400);
    const tree = render();
    scrollTo(tree, 3000, 4000);
    expect(listRows(tree)).toHaveLength(
      RENDER_WINDOW.first + RENDER_WINDOW.step,
    );

    // Every title matches, so the new list's first page lays out exactly as
    // the old one did when it grew.
    const [field] = tree.root.findAll(
      (node) =>
        typeof node.props.onChangeText === "function" &&
        node.props.accessibilityLabel !== undefined,
    );
    act(() => field!.props.onChangeText("Doc"));
    expect(listRows(tree)).toHaveLength(RENDER_WINDOW.first);

    scrollTo(tree, 3000, 4000);
    expect(listRows(tree)).toHaveLength(
      RENDER_WINDOW.first + RENDER_WINDOW.step,
    );
  });

  it("draws a short library whole", () => {
    documentRows = many(12);
    const tree = render();

    expect(listRows(tree)).toHaveLength(12);
  });
});

// #6055: a file shared out and changed goes back onto the same document.
describe("Documents upload a new version (#6055)", () => {
  const MINE = {
    id: "d-1",
    title: "Chapter bylaws",
    uploaded_by: "u-viewer",
    created_at: "2026-08-12T14:00:00.000Z",
  };
  const THEIRS = {
    id: "d-2",
    title: "Budget FY2026",
    uploaded_by: "u-ana",
    created_at: "2026-10-01T14:00:00.000Z",
  };
  const DRIVE = {
    id: "d-3",
    title: "Rush schedule",
    uploaded_by: "u-viewer",
    drive_file_id: "drive-3",
    created_at: "2026-10-02T14:00:00.000Z",
  };
  const PICKED = {
    uri: "file:///bylaws-v2.pdf",
    filename: "bylaws-v2.pdf",
    contentType: "application/pdf",
    byteSize: 2048,
  };

  const longPress = (tree: ReactTestRenderer, label: string) => {
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === label)!
        .props.onLongPress(),
    );
    return tree.root.findByType(DocumentActionsSheet);
  };
  // One long-press, then the sheet's Upload a new version for its target.
  // The screen's handler starts the upload without returning it, so this
  // settles what can settle and leaves a held request waiting.
  const uploadVersion = async (tree: ReactTestRenderer, label: string) => {
    const sheet = longPress(tree, label);
    await act(async () => sheet.props.onUploadVersion(sheet.props.target));
  };

  it("offers it on the member's own upload only, never another's or a Drive file", () => {
    permissions = ["chapter_docs:upload"];
    documentRows = [MINE, THEIRS, DRIVE];
    const tree = render();
    expect(
      longPress(tree, "Chapter bylaws").props.target.canUploadVersion,
    ).toBe(true);
    expect(longPress(tree, "Budget FY2026").props.target.canUploadVersion).toBe(
      false,
    );
    expect(longPress(tree, "Rush schedule").props.target.canUploadVersion).toBe(
      false,
    );
  });

  it("withholds it from an uploader who has lost upload", () => {
    documentRows = [MINE];
    const tree = render();
    expect(
      longPress(tree, "Chapter bylaws").props.target.canUploadVersion,
    ).toBe(false);
  });

  it("offers it on anyone's upload to whoever manages documents", () => {
    permissions = ["chapter_docs:manage"];
    documentRows = [THEIRS];
    const tree = render();
    expect(longPress(tree, "Budget FY2026").props.target.canUploadVersion).toBe(
      true,
    );
  });

  it("puts the picked file on the same document", async () => {
    documentRows = [MINE];
    pickFile.mockResolvedValue({ status: "picked", image: PICKED });
    requestVersion.mockResolvedValue({});
    replaceFile.mockResolvedValue({});
    const tree = render();
    const sheet = longPress(tree, "Chapter bylaws");

    await act(async () => sheet.props.onUploadVersion(sheet.props.target));

    expect(requestVersion).toHaveBeenCalledWith({
      id: "d-1",
      filename: "bylaws-v2.pdf",
      content_type: "application/pdf",
      size_bytes: 2048,
    });
    expect(replaceFile).toHaveBeenCalledWith({
      id: "d-1",
      storage_path: "chapters/c/documents/v2/bylaws-v2.pdf",
      content_type: "application/pdf",
      byte_size: 2048,
    });
  });

  it("sends nothing when the picker is cancelled, and says so when it fails", async () => {
    documentRows = [MINE];
    pickFile.mockResolvedValue({ status: "cancelled" });
    const tree = render();

    await uploadVersion(tree, "Chapter bylaws");
    expect(requestVersion).not.toHaveBeenCalled();

    pickFile.mockResolvedValue({ status: "picked", image: PICKED });
    requestVersion.mockRejectedValue(new Error("nope"));
    await uploadVersion(tree, "Chapter bylaws");
    expect(replaceFile).not.toHaveBeenCalled();
    expect(screenText(tree)).toContain(
      "Couldn't upload a new version of “Chapter bylaws”.",
    );
  });

  it("keeps each upload's spinner and failure to its own file", async () => {
    permissions = ["chapter_docs:upload"];
    const SECOND = { ...MINE, id: "d-4", title: "Rush budget" };
    documentRows = [MINE, SECOND];
    pickFile.mockResolvedValue({ status: "picked", image: PICKED });
    const tree = render();
    const busy = (label: string) =>
      listRows(tree).find((row) => row.props.label === label)!.props.busy;

    // The first fails, and says so.
    requestVersion.mockRejectedValueOnce(new Error("nope"));
    await uploadVersion(tree, "Chapter bylaws");
    expect(screenText(tree)).toContain(
      "Couldn't upload a new version of “Chapter bylaws”.",
    );

    // The second starts and waits: its row spins, the first's failure stays.
    let release!: () => void;
    requestVersion.mockReturnValueOnce(
      new Promise((resolve) => {
        release = () => resolve({});
      }),
    );
    replaceFile.mockResolvedValue({});
    await uploadVersion(tree, "Rush budget");
    expect(busy("Rush budget")).toBe(true);
    expect(busy("Chapter bylaws")).toBe(false);
    expect(screenText(tree)).toContain(
      "Couldn't upload a new version of “Chapter bylaws”.",
    );

    await act(async () => release());
    expect(busy("Rush budget")).toBe(false);
    expect(screenText(tree)).toContain(
      "Couldn't upload a new version of “Chapter bylaws”.",
    );
  });
});

describe("Documents rename and move (#5563)", () => {
  const MINE = {
    id: "d-1",
    title: "Chapter bylaws",
    folder: "Bylaws",
    uploaded_by: "u-viewer",
    created_at: "2026-10-03T14:00:00.000Z",
  };
  const THEIRS = {
    id: "d-2",
    title: "Budget FY2026",
    folder: "Bylaws",
    uploaded_by: "u-ana",
    created_at: "2026-10-01T14:00:00.000Z",
  };
  const LINKED = {
    id: "d-3",
    title: "Rush schedule",
    uploaded_by: "u-viewer",
    drive_file_id: "drive-3",
    drive_link_status: "active",
    created_at: "2026-10-02T14:00:00.000Z",
  };
  const FOLDER_COPY = {
    id: "d-4",
    title: "Synced minutes",
    uploaded_by: "u-viewer",
    drive_file_id: "drive-4",
    created_at: "2026-10-04T14:00:00.000Z",
  };
  const BYLAWS = { id: "f-1", name: "Bylaws", sort_order: 0 };
  const EXEC = {
    id: "f-2",
    name: "Exec",
    sort_order: 1,
    who_can_see: ["tier:t-exec"],
  };

  const longPress = (tree: ReactTestRenderer, label: string) => {
    act(() =>
      listRows(tree)
        .find((row) => row.props.label === label)!
        .props.onLongPress(),
    );
    return tree.root.findByType(DocumentActionsSheet);
  };
  const moveSheet = (tree: ReactTestRenderer) =>
    tree.root
      .findAllByType(OptionSheet)
      .find((sheet) => sheet.props.title === "Move to folder")!;

  it("offers Rename and Move to the uploader, and neither to another member", () => {
    folderRows = [BYLAWS];
    documentRows = [MINE, THEIRS];
    const tree = render();
    const mine = longPress(tree, "Chapter bylaws").props.target;
    expect([mine.canRename, mine.canMove]).toEqual([true, true]);
    const theirs = longPress(tree, "Budget FY2026").props.target;
    expect([theirs.canRename, theirs.canMove]).toEqual([false, false]);
  });

  it("moves a file added by its Drive link, never a Drive folder copy", () => {
    permissions = ["chapter_docs:manage"];
    documentRows = [LINKED, FOLDER_COPY];
    const tree = render();
    const linked = longPress(tree, "Rush schedule").props.target;
    expect([linked.canRename, linked.canMove]).toEqual([false, true]);
    const copy = longPress(tree, "Synced minutes").props.target;
    expect([copy.canRename, copy.canMove]).toEqual([false, false]);
  });

  it("offers no Move out of a folder the uploader can no longer see", () => {
    // Bylaws isn't among this member's folders: its list left them off.
    folderRows = [EXEC];
    documentRows = [MINE];
    const tree = render();
    const target = longPress(tree, "Chapter bylaws").props.target;
    expect([target.canRename, target.canMove]).toEqual([true, false]);
  });

  it("names the actions the long press holds, to a screen reader", () => {
    folderRows = [BYLAWS];
    documentRows = [MINE];
    const tree = render();
    expect(
      listRows(tree).find((row) => row.props.label === "Chapter bylaws")!.props
        .longPressLabel,
    ).toBe("Star, rename or move");
  });

  it("moves the file on the folder's tap", async () => {
    folderRows = [BYLAWS, { id: "f-3", name: "Rush", sort_order: 2 }];
    documentRows = [MINE];
    const tree = render();
    const sheet = longPress(tree, "Chapter bylaws");
    act(() => sheet.props.onMove(sheet.props.target));
    await act(async () => moveSheet(tree).props.onSelect("Rush"));
    expect(updateDocument).toHaveBeenCalledWith({ id: "d-1", folder: "Rush" });
  });

  it("asks first when the move changes who can see it", async () => {
    folderRows = [BYLAWS, EXEC];
    documentRows = [{ ...MINE, folder: "Exec" }];
    const alert = vi.spyOn(Alert, "alert").mockImplementation(() => undefined);
    const tree = render();
    const sheet = longPress(tree, "Chapter bylaws");
    act(() => sheet.props.onMove(sheet.props.target));
    await act(async () => {
      void moveSheet(tree).props.onSelect(null);
    });
    expect(alert.mock.calls[0]?.slice(0, 2)).toEqual([
      "Move to No folder?",
      "Everyone in the chapter will see it.",
    ]);
    expect(updateDocument).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0]![2] as {
      text: string;
      onPress: () => void;
    }[];
    await act(async () => buttons.find((b) => b.text === "Move")!.onPress());
    expect(updateDocument).toHaveBeenCalledWith({ id: "d-1", folder: null });
    alert.mockRestore();
  });

  it("renames the file from its Rename sheet", async () => {
    folderRows = [BYLAWS];
    documentRows = [MINE];
    const tree = render();
    const sheet = longPress(tree, "Chapter bylaws");
    act(() => sheet.props.onRename(sheet.props.target));
    const rename = tree.root.findByType(RenameDocumentSheet);
    expect(rename.props.name).toBe("Chapter bylaws");
    await act(async () => rename.props.onSubmit("Bylaws 2026"));
    expect(updateDocument).toHaveBeenCalledWith({
      id: "d-1",
      title: "Bylaws 2026",
    });
  });
});
