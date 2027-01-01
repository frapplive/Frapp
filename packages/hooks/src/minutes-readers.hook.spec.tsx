/**
 * `useMinutesReadersPicker` (#7891): a draft's tick saves through the
 * editor, posted minutes change their Documents row for a folder manager,
 * the count is read again after each change, and Edit folder and Move show
 * only to whoever may use them.
 */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MinutesReadersDto } from "./minutes-readers";
import { useMinutesReadersPicker } from "./minutes-readers";

const state = vi.hoisted(() => ({
  readers: undefined as unknown,
  folders: [] as Record<string, unknown>[],
  permissions: [] as string[],
  documents: [] as Record<string, unknown>[],
  invalidate: vi.fn(),
  updateRow: vi.fn(),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    data: state.readers,
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useQueryClient: () => ({ invalidateQueries: state.invalidate }),
}));
vi.mock("./use-frapp-client", () => ({
  useActiveChapterId: () => "c1",
  useFrappClient: () => ({}),
}));
vi.mock("./use-documents", () => ({
  useDocumentFolders: () => ({ data: state.folders }),
  useUpdateDocument: () => ({ mutateAsync: state.updateRow }),
}));
vi.mock("./use-user", () => ({
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("./resources-view", () => ({
  menuFolderOf: () => null,
  useResourcesData: () => ({
    index: { documents: state.documents },
    folderRows: state.folders,
    viewer: { userId: "u1", manages: false, uploads: false },
  }),
}));
vi.mock("./resource-menu", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./resource-menu")>()),
  fileMenu: () => [{ action: "move" }],
}));

const dto: MinutesReadersDto = {
  folder: { id: "f1", name: "Minutes" },
  folder_open_to_everyone: false,
  readers_added: null,
  groups: [
    { entry: "role:actives", label: "Actives", count: 37, state: "on_folder" },
    { entry: "role:new", label: "New members", count: 9, state: "invited_off" },
  ],
  total: 38,
  leaves_out: false,
};

beforeEach(() => {
  state.readers = dto;
  state.folders = [{ id: "f1", name: "Minutes", my_level: "view" }];
  state.permissions = [];
  state.documents = [{ id: "d1", meeting_id: "m1", folder: "Minutes" }];
  state.invalidate = vi.fn(async () => undefined);
  state.updateRow = vi.fn(async () => ({}));
});

describe("useMinutesReadersPicker", () => {
  it("saves a draft's tick through the editor and reads the count again", async () => {
    const save = vi.fn(async () => true);
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "draft" }, save),
    );
    expect(result.current.canChange).toBe(true);
    expect(result.current.canMove).toBe(false);
    let said: string | null = "unset";
    await act(async () => {
      said = await result.current.toggle("role:new");
    });
    expect(said).toBeNull();
    expect(save).toHaveBeenCalledWith(["role:new"]);
    expect(state.updateRow).not.toHaveBeenCalled();
    expect(state.invalidate).toHaveBeenCalledWith({
      queryKey: ["minutes-readers", "c1", "m1"],
    });
  });

  it("says the API's words when a draft's tick is refused", async () => {
    const save = vi.fn(async () => {
      throw Object.assign(new Error("x"), {
        status: 400,
        message: "Readers can be added by role or tier of this chapter only",
      });
    });
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "draft" }, save),
    );
    let said: string | null = null;
    await act(async () => {
      said = await result.current.toggle("role:new");
    });
    expect(said).not.toBeNull();
    expect(state.invalidate).not.toHaveBeenCalled();
  });

  it("changes nothing on posted minutes for someone who doesn't manage the folder", async () => {
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "posted" }),
    );
    expect(result.current.canChange).toBe(false);
    expect(result.current.canEditFolder).toBe(false);
    await act(async () => {
      await result.current.toggle("role:new");
    });
    expect(state.updateRow).not.toHaveBeenCalled();
  });

  it("changes a posted set's row for whoever posted it, whom the API lets", async () => {
    state.documents = [
      { id: "d1", meeting_id: "m1", folder: "Minutes", uploaded_by: "u1" },
    ];
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "posted" }),
    );
    expect(result.current.canChange).toBe(true);
    expect(result.current.canEditFolder).toBe(false);
  });

  it("changes a posted set's row for a folder manager", async () => {
    state.folders = [{ id: "f1", name: "Minutes", my_level: "manage" }];
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "posted" }),
    );
    expect(result.current.canChange).toBe(true);
    expect(result.current.canEditFolder).toBe(true);
    expect(result.current.canMove).toBe(true);
    expect(result.current.row).toMatchObject({ id: "d1" });
    await act(async () => {
      await result.current.toggle("role:new");
    });
    expect(state.updateRow).toHaveBeenCalledWith({
      id: "d1",
      also_seen_by: ["role:new"],
    });
    expect(state.invalidate).toHaveBeenCalledTimes(1);
  });

  it("offers Edit folder on a draft to Manage documents, from the folders alone", () => {
    state.permissions = ["chapter_docs:manage"];
    state.folders = [];
    const { result } = renderHook(() =>
      useMinutesReadersPicker({ id: "m1", status: "draft" }, vi.fn()),
    );
    expect(result.current.canEditFolder).toBe(true);
    state.permissions = [];
    state.folders = [{ id: "f1", name: "Minutes", my_level: "manage" }];
    expect(
      renderHook(() =>
        useMinutesReadersPicker({ id: "m1", status: "draft" }, vi.fn()),
      ).result.current.canEditFolder,
    ).toBe(true);
  });
});
