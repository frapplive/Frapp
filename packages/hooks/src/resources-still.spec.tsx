// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { GateOpenProvider } from "./kept-gate";
import { keptDocuments, keptStars } from "./kept-lists";
import { KeptShellContextProvider, type KeptShell } from "./kept-shell";
import {
  documentRow,
  folderRow,
  resetResourceRowIds,
} from "./resources-fixtures";
import { useResourcesData, useResourcesTop } from "./resources-view";

/**
 * Resources' own page from the names a device kept: what the page is handed
 * while its reads are out, fail, or are refused.
 */

const reads = vi.hoisted(() => ({
  summary: {} as object,
  stars: {} as object,
  permissions: undefined as string[] | undefined,
  kept: ["chapter_docs:upload"] as string[],
}));
vi.mock("./use-documents", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-documents")>()),
  useDocumentsSummary: () => reads.summary,
  useDocumentStars: () => reads.stars,
  useDocumentAccessOptions: () => ({ data: undefined }),
}));
vi.mock("./use-user", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./use-user")>()),
  useMyPermissions: () => ({
    data: reads.permissions && { permissions: reads.permissions },
  }),
  useViewerUserId: () => "user-me",
}));
vi.mock("./chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./chapter-gates")>()),
  useChatOnly: () => false,
}));
vi.mock("./shell-look", () => ({
  useShellLook: () => ({ access: { permissions: reads.kept } }),
}));

const out = {
  data: undefined,
  error: null,
  isError: false,
  isFetching: true,
  fetchStatus: "fetching",
  refetch: vi.fn(),
};
const fails = (statusCode: number) => ({
  ...out,
  isError: true,
  isFetching: false,
  fetchStatus: "idle",
  error: { statusCode, message: "no" },
});

function library() {
  resetResourceRowIds();
  const folders = [folderRow("House"), folderRow("House / Kitchen")];
  const documents = [
    documentRow("Lease", { folder: "House" }),
    documentRow("Menu", {
      folder: "House / Kitchen",
      who_can_see: ["tier:officers"],
    }),
    ...["A", "B", "C"].map((title) => documentRow(title, { folder: "House" })),
  ];
  return { folders, documents };
}

let kept: Partial<KeptShell>;
const wrapper = ({ children }: { children: ReactNode }) => (
  <GateOpenProvider value>
    <KeptShellContextProvider value={kept as KeptShell}>
      {children}
    </KeptShellContextProvider>
  </GateOpenProvider>
);
const data = () => renderHook(() => useResourcesData(), { wrapper }).result;

beforeEach(() => {
  reads.summary = out;
  reads.stars = out;
  reads.permissions = undefined;
  reads.kept = ["chapter_docs:upload"];
  kept = { documents: keptDocuments(library()) };
});

describe("useResourcesData from the names this device kept", () => {
  it("hands them out while the library is out, with the buttons last held", () => {
    const { current } = data();
    expect(current.index).toBeNull();
    expect(current.still!.folders.map((place) => place.key)).toHaveLength(1);
    expect(current).toMatchObject({ unread: null, stuck: false });
    expect(current.viewer.uploads).toBe(false);
    expect(current.buttonsFor).toMatchObject({ uploads: true, manages: false });
  });

  it("draws the buttons by the live answer once the library is in", () => {
    reads.summary = { ...out, data: library(), isFetching: false };
    reads.permissions = [];
    const { current } = data();
    expect(current.still).toBeNull();
    expect(current.buttonsFor.uploads).toBe(false);
  });

  it("keeps them up through a failure, which can be tried again", () => {
    reads.summary = fails(503);
    const { current } = data();
    expect(current.still).not.toBeNull();
    expect(current.stuck).toBe(true);
    current.unread!.retry();
    expect(out.refetch).toHaveBeenCalled();
  });

  it("takes them down when the library is refused, and leaves the error", () => {
    reads.summary = fails(403);
    const { current } = data();
    expect(current).toMatchObject({ still: null, unread: null, failed: true });
  });

  it("leaves day one for the read to say", () => {
    kept = { documents: keptDocuments({ folders: [], documents: [] }) };
    expect(data().current.still).toBeNull();
  });
});

describe("the starred files from the names this device kept", () => {
  const top = () =>
    renderHook(
      () =>
        useResourcesTop(useResourcesData().still!, {
          still: true,
          meetingsApart: false,
        }),
      { wrapper },
    ).result.current;

  it("draws the kept stars, through a failure of theirs too", () => {
    const { documents } = library();
    kept.stars = keptStars({
      folder_ids: [],
      document_ids: [documents[0]!.id],
    });
    for (const stars of [out, fails(503)]) {
      reads.stars = stars;
      expect(top().starred).toHaveLength(1);
      expect(top().starredComing).toBe(0);
    }
  });

  it("holds a row for each starred thing whose name wasn't kept", () => {
    kept.stars = keptStars({
      folder_ids: ["a-folder-inside"],
      document_ids: ["a-file-with-readers"],
    });
    expect(top()).toMatchObject({ starred: [], starredComing: 2 });
  });
});
