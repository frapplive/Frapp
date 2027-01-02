import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  status: undefined as unknown,
  failed: false,
  disconnect: vi.fn(),
  offline: false,
  folders: [] as unknown[],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast,
  errorToast: (said: object) => toast({ ...said, tone: "error" }),
}));
vi.mock("@/lib/connection/use-connection", () => ({
  useConnection: () => ({ isOffline: state.offline }),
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
    useMyPermissions: () => ({ data: { permissions: state.permissions } }),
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
  };
});
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentFolders: () => ({ data: state.folders }),
  useDocumentTypes: () => ({ data: [] }),
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-google-drive", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useGoogleDriveStatus: () => ({
    data: state.status,
    isPending: state.status === undefined && !state.failed,
    isError: state.failed,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useDisconnectGoogleDrive: () => ({
    mutateAsync: state.disconnect,
    isPending: false,
  }),
}));

import {
  DriveScreen,
  ResourcesScreen,
} from "@/frapp/settings/resources-screen";
import { router } from "expo-router";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const CONNECTED = {
  available: true,
  service_account_email: null,
  picker: null,
  connection: {
    folder_id: "f1",
    folder_name: "Chapter files",
    folder_url: "https://drive.google.com/drive/folders/f1",
    status: "active",
    connected_at: new Date().toISOString(),
    last_synced_at: null,
    synced_count: 12,
    skipped_count: 0,
    folders_left_out: 0,
    syncing: false,
  },
};

/** Settings › Chapter › Resources on the phone (3F8, #7450). */
describe("the phone's Chapter › Resources", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.permissions = ["*"];
    state.status = CONNECTED;
    state.failed = false;
    state.offline = false;
    state.disconnect.mockResolvedValue(undefined);
    state.folders = [
      {
        id: "folder-9",
        name: "Chapter files",
        drive_folder_id: "f1",
        my_level: "manage",
      },
    ];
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
  const press = async (label: string) => {
    const node = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        each.props.accessibilityLabel === label,
    )[0];
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () => node.props.onPress());
  };

  it("names the connected folder under Documents' Tools", async () => {
    await draw(<ResourcesScreen />);
    const said = screenText(tree!);
    expect(said).toContain("Google Drive");
    expect(said).toContain("Chapter files");
  });

  it("offers no Drive row without chapter_docs:manage", async () => {
    state.permissions = ["members:view"];
    await draw(<ResourcesScreen />);
    expect(screenText(tree!)).not.toContain("Google Drive");
  });

  it('disconnects only after asking, from the folder\'s "..." (#7900)', async () => {
    await draw(<DriveScreen />);
    // Rare, so never a button on the page: last in the folder's menu.
    const loose = () =>
      tree!.root.findAll(
        (each) =>
          (each.type as unknown) === "Pressable" &&
          each.props.accessibilityLabel === "Disconnect",
      );
    expect(loose()).toHaveLength(0);
    const more = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        each.props.accessibilityLabel === "More for Chapter files",
    )[0];
    await act(async () =>
      more!.props.onPress({ nativeEvent: { pageX: 300, pageY: 200 } }),
    );
    const said = screenText(tree!);
    expect(said.indexOf("Open in Google Drive")).toBeLessThan(
      said.lastIndexOf("Disconnect"),
    );
    await press("Disconnect");
    expect(state.disconnect).not.toHaveBeenCalled();
    expect(screenText(tree!)).toContain("Disconnect Chapter files?");
    const buttons = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        each.props.accessibilityLabel === "Disconnect",
    );
    await act(async () => buttons[buttons.length - 1]!.props.onPress());
    expect(state.disconnect).toHaveBeenCalled();
  });

  it("opens the connected folder's Who can see and edit, never today's Documents", async () => {
    await draw(<DriveScreen />);
    const row = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        String(each.props.accessibilityLabel ?? "").startsWith(
          "Who sees its files",
        ),
    )[0];
    await act(async () => row!.props.onPress());
    expect(router.push).toHaveBeenCalledWith("/resource-access?id=folder-9");
  });

  it("leaves Who sees its files out until the viewer can manage the folder", async () => {
    state.folders = [
      {
        id: "folder-9",
        name: "Chapter files",
        drive_folder_id: "f1",
        my_level: "view",
      },
    ];
    await draw(<DriveScreen />);
    expect(screenText(tree!)).not.toContain("Who sees its files");
  });

  it("offers Connect while no folder is connected", async () => {
    state.status = { ...CONNECTED, connection: null };
    await draw(<DriveScreen />);
    expect(screenText(tree!)).toContain("Connect Google Drive");
  });

  it("says a failed read", async () => {
    state.status = undefined;
    state.failed = true;
    await draw(<DriveScreen />);
    expect(screenText(tree!)).toContain("Couldn't load Google Drive.");
  });
});
