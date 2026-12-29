/**
 * What Resources reads after it opens (#7680): an open folder's files, one
 * file by its id, and every file for a search.
 */
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildResourceIndex } from "./resources-browse";
import { documentRow, folderRow } from "./resources-fixtures";
import {
  usePlaceFiles,
  useResourceFile,
  useResourceSearchLibrary,
} from "./resources-view";

type Read = {
  data?: unknown;
  error?: unknown;
  isError?: boolean;
  isLoading?: boolean;
};

const state = vi.hoisted(() => ({
  list: {} as Read,
  file: {} as Read,
  held: undefined as unknown,
  asked: [] as unknown[],
  refetch: vi.fn(),
}));

vi.mock("./use-documents", async (importOriginal) => {
  const read = (from: () => Read, name: string) => (options: unknown) => {
    const { enabled = true } = (options ?? {}) as { enabled?: boolean };
    if (enabled) state.asked.push(name);
    return {
      isError: false,
      error: null,
      isFetching: false,
      isLoading: false,
      refetch: state.refetch,
      ...(enabled ? from() : {}),
    };
  };
  return {
    ...(await importOriginal<typeof import("./use-documents")>()),
    useDocuments: read(() => state.list, "list"),
    useDocument: (_id: string, options: unknown) =>
      read(() => state.file, "file")(options),
    useHeldDocument: () => state.held,
  };
});

const chart = documentRow("Chore chart", { id: "d-chart", folder: "House" });
const keys = documentRow("Alarm code", { id: "d-keys", folder: "House" });
const index = buildResourceIndex(
  [
    folderRow("House", { files: 2, changed_at: null }),
    folderRow("Rush", { files: 0, changed_at: null }),
  ],
  [chart],
);
const house = index.byFolderName.get("House")!;

beforeEach(() => {
  state.list = {};
  state.file = {};
  state.held = undefined;
  state.asked = [];
  state.refetch.mockReset();
});

describe("usePlaceFiles", () => {
  it("reads a folder's files as it is opened, and lists them by name", () => {
    state.list = { isLoading: true };
    const { result, rerender } = renderHook(() => usePlaceFiles(house));
    expect(result.current).toMatchObject({ place: house, waiting: 2 });

    state.list = { data: [chart, keys] };
    rerender();
    expect(result.current).toMatchObject({ waiting: 0, failed: null });
    expect(result.current.place!.files).toEqual([keys, chart]);
  });

  it("asks for nothing where the page already holds every file", () => {
    const rush = index.byFolderName.get("Rush")!;
    const { result } = renderHook(() => usePlaceFiles(rush));
    expect(state.asked).toEqual([]);
    expect(result.current).toEqual({ place: rush, waiting: 0, failed: null });
  });

  it("says the files didn't load, and asks again", () => {
    state.list = { isError: true, error: new Error("down") };
    const { result } = renderHook(() => usePlaceFiles(house));
    expect(result.current.waiting).toBe(0);
    result.current.failed!.retry();
    expect(state.refetch).toHaveBeenCalledOnce();
  });
});

describe("useResourceFile", () => {
  const opening = { opening: true };

  it("asks for nothing the page already holds", () => {
    const { result } = renderHook(() =>
      useResourceFile("d-chart", index, opening),
    );
    expect(result.current.doc).toBe(chart);
    expect(state.asked).toEqual([]);
  });

  it("starts an opened file from the folder's list it was pressed in", () => {
    state.held = keys;
    state.file = { isLoading: true };
    const { result } = renderHook(() =>
      useResourceFile("d-keys", index, opening),
    );
    expect(result.current).toMatchObject({ doc: keys, waiting: false });
    expect(state.asked).toEqual(["file"]);
  });

  it("draws a list's row before an older read, where it isn't the file's own page", () => {
    state.held = { ...keys, who_can_see: null };
    state.file = { data: { ...keys, who_can_see: ["tier:exec"] } };
    const { result } = renderHook(() => useResourceFile("d-keys", index));
    expect(result.current.doc!.who_can_see).toBeNull();
  });

  it("reads one named elsewhere only once the page has no row for it", () => {
    state.file = { data: keys };
    const { result, rerender } = renderHook(
      ({ at }) => useResourceFile("d-keys", at),
      { initialProps: { at: null as typeof index | null } },
    );
    expect(state.asked).toEqual([]);
    rerender({ at: index });
    expect(result.current.doc).toEqual(keys);

    state.asked = [];
    state.held = keys;
    rerender({ at: index });
    expect(state.asked).toEqual([]);
  });

  it("drops a file it is refused, and keeps one it only failed to read", () => {
    state.held = keys;
    state.file = { isError: true, error: { statusCode: 503 } };
    const { result, rerender } = renderHook(() =>
      useResourceFile("d-keys", index, opening),
    );
    expect(result.current.doc).toEqual(keys);

    state.file = { isError: true, error: { statusCode: 404 } };
    rerender();
    expect(result.current).toEqual({ doc: null, waiting: false, failed: null });

    state.held = undefined;
    state.file = { isError: true, error: { statusCode: 503 } };
    rerender();
    expect(result.current.failed).not.toBeNull();
  });

  it("never draws a meeting's minutes from their own read", () => {
    state.file = { data: { ...keys, meeting_id: "m-1" } };
    const { result } = renderHook(() =>
      useResourceFile("d-keys", null, opening),
    );
    expect(result.current.doc).toBeNull();
  });
});

describe("useResourceSearchLibrary", () => {
  it("reads every file only for a search", () => {
    state.list = { data: [chart, keys] };
    const { result, rerender } = renderHook(useResourceSearchLibrary, {
      initialProps: { enabled: false },
    });
    expect(state.asked).toEqual([]);
    expect(result.current.library).toBeNull();
    rerender({ enabled: true });
    expect(result.current.library).toHaveLength(2);
  });
});
