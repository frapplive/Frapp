import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  status: undefined as unknown,
  failed: false,
  disconnect: vi.fn(),
  offline: false,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  toast,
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
    status: "ok",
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

  it("disconnects only after asking", async () => {
    await draw(<DriveScreen />);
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
