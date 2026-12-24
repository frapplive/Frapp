import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  types: [] as { id: string; name: string; sort_order: number }[] | undefined,
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: false }),
}));
vi.mock("@/frapp/resources/drive-status", () => ({
  ConnectDriveDialog: () => null,
}));
vi.mock("expo-web-browser", () => ({
  openBrowserAsync: vi.fn(async () => ({})),
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => false,
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChapterAccent: () => null,
    useFeatureModule: () => ({
      ready: true,
      on: true,
      canManage: true,
      pending: false,
      set: vi.fn(),
    }),
    useWhoCan: () => ({
      loading: false,
      failed: false,
      retry: vi.fn(),
      hues: new Map(),
      rowsFor: () => [],
      viewOf: () => null,
    }),
    useDriveSettings: () => ({ manages: false }),
  };
});
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentTypes: () => ({
    data: state.types,
    isPending: state.types === undefined,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateDocumentType: () => ({
    mutateAsync: state.create,
    isPending: false,
  }),
  useUpdateDocumentType: () => ({
    mutateAsync: state.update,
    isPending: false,
  }),
  useDeleteDocumentType: () => ({
    mutateAsync: state.remove,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));

import { router } from "expo-router";
import {
  ResourcesDocumentTypesScreen,
  ResourcesScreen,
} from "@/frapp/settings/resources-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const TYPES = [
  { id: "t1", name: "Bylaws", sort_order: 0 },
  { id: "t2", name: "Minutes", sort_order: 1 },
];

/**
 * Settings › Chapter › Resources › Document types on the phone (#7900):
 * web's `document-types.spec.tsx`, the same list, gates and words.
 */
describe("the phone's Document types", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.types = TYPES;
    state.create.mockResolvedValue({});
    state.update.mockResolvedValue({});
    state.remove.mockResolvedValue({});
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });
  const draw = async (screen: React.ReactNode) => {
    await act(async () => {
      tree = create(<FrappUi>{screen}</FrappUi>);
    });
    return tree!;
  };
  const pressables = (label: string) =>
    tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        each.props.accessibilityLabel === label &&
        typeof each.props.onPress === "function",
    );
  const press = async (label: string, last = false) => {
    const found = pressables(label);
    const node = last ? found[found.length - 1] : found[0];
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };
  const type = async (text: string) => {
    const field = tree!.root.findAll(
      (each) => typeof each.props.onChangeText === "function",
    )[0];
    if (!field) throw new Error("No field");
    await act(async () => field.props.onChangeText(text));
  };

  it("lists the row under Documents' Tools for a member, and opens the list", async () => {
    state.permissions = ["members:view"];
    await draw(<ResourcesScreen />);
    expect(screenText(tree!)).toContain("Document types");
    expect(screenText(tree!)).toContain("2 types");
    const row = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        String(each.props.accessibilityLabel ?? "").startsWith(
          "Document types",
        ),
    )[0];
    await act(async () => row!.props.onPress());
    expect(router.push).toHaveBeenCalledWith(
      expect.stringContaining("view=document-types"),
    );
  });

  it("reads the list as facts for a member", async () => {
    state.permissions = ["members:view", "chapter_docs:upload"];
    await draw(<ResourcesDocumentTypesScreen />);
    expect(screenText(tree!)).toContain("Bylaws");
    expect(pressables("New type")).toHaveLength(0);
  });

  it("adds a type for chapter_docs:manage", async () => {
    state.permissions = ["members:view", "chapter_docs:manage"];
    await draw(<ResourcesDocumentTypesScreen />);
    await press("New type");
    await type(" Budget ");
    await press("New type", true);
    expect(state.create).toHaveBeenCalledWith({ name: "Budget" });
  });

  it("renames a type from its row", async () => {
    await draw(<ResourcesDocumentTypesScreen />);
    const row = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        String(each.props.accessibilityLabel ?? "").startsWith("Minutes"),
    )[0];
    await act(async () => row!.props.onPress());
    await type("Meeting minutes");
    await press("Save");
    expect(state.update).toHaveBeenCalledWith({
      id: "t2",
      name: "Meeting minutes",
    });
  });

  it("deletes a type only after asking", async () => {
    await draw(<ResourcesDocumentTypesScreen />);
    const row = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        String(each.props.accessibilityLabel ?? "").startsWith("Bylaws"),
    )[0];
    await act(async () => row!.props.onPress());
    await press("Delete type");
    expect(state.remove).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Delete Bylaws?");
    await press("Delete", true);
    expect(state.remove).toHaveBeenCalledWith("t1");
  });
});
