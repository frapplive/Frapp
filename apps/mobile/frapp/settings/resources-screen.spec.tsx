import { StyleSheet } from "react-native";
import * as Clipboard from "expo-clipboard";
import { color } from "@repo/theme/phone";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  status: undefined as unknown,
  failed: false,
  disconnect: vi.fn(),
  offline: false,
  chatOnly: false,
  folders: [] as unknown[],
}));
/** What the switch for access in Drive asks (#6598), through the real hook. */
const api = vi.hoisted(() => ({ POST: vi.fn(), DELETE: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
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
  useChatOnly: () => state.chatOnly,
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
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import * as WebBrowser from "expo-web-browser";
import { router } from "expo-router";
import { FrappUi } from "@/frapp/ui/provider";
import { LockedHere } from "@repo/ui/phone/locked";
import { screenText } from "@/test/screen-text";

const ACCESS = {
  state: "off",
  updating: false,
  folders_done: 0,
  folders_total: 0,
  checked_at: null,
  problem: null,
  problem_folder: null,
  refused: [],
};

const CONNECTED = {
  available: true,
  service_account_email: "frapp@example.com",
  picker: null,
  access: ACCESS as Record<string, unknown>,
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
    state.chatOnly = false;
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
      tree = create(
        <QueryClientProvider client={new QueryClient()}>
          <FrappClientProvider client={api as never} chapterId="c1">
            <FrappUi>{screen}</FrappUi>
          </FrappClientProvider>
        </QueryClientProvider>,
      );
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

  it("opens the connected folder's Permissions, never today's Documents", async () => {
    await draw(<DriveScreen />);
    const row = tree!.root.findAll(
      (each) =>
        (each.type as unknown) === "Pressable" &&
        String(each.props.accessibilityLabel ?? "").startsWith("Permissions"),
    )[0];
    await act(async () => row!.props.onPress());
    expect(router.push).toHaveBeenCalledWith("/resource-access?id=folder-9");
  });

  it("leaves Permissions out until the viewer can manage the folder", async () => {
    state.folders = [
      {
        id: "folder-9",
        name: "Chapter files",
        drive_folder_id: "f1",
        my_level: "view",
      },
    ];
    await draw(<DriveScreen />);
    expect(screenText(tree!)).not.toContain("Permissions");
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

  describe("who can open it in Drive follows Frapp (#6598)", () => {
    const FOLLOW = "Access in Drive follows Frapp";
    const withAccess = (access: Record<string, unknown>) => {
      state.status = { ...CONNECTED, access: { ...ACCESS, ...access } };
    };
    const follow = () =>
      tree!.root.findAll(
        (each) =>
          each.props.accessibilityLabel === FOLLOW &&
          typeof each.props.onValueChange === "function",
      )[0];
    const flip = async (on: boolean) => {
      await act(async () => {
        follow()!.props.onValueChange(on);
        await new Promise((resolve) => setTimeout(resolve));
      });
    };
    const refused = (code: string) => ({
      error: { code, status: 409 },
      response: { status: 409 },
    });

    it("is the folder's last row, and off", async () => {
      await draw(<DriveScreen />);
      const said = screenText(tree!);
      expect(said.indexOf("Permissions")).toBeLessThan(said.indexOf(FOLLOW));
      expect(follow()!.props.value).toBe(false);
    });

    it("opens the list of who would lose access before it turns on", async () => {
      api.POST.mockResolvedValue({ data: { ready: false } });
      await draw(<DriveScreen />);
      await flip(true);
      expect(api.POST).toHaveBeenCalledExactlyOnceWith(
        "/v1/google-drive/access/review",
        expect.anything(),
      );
      expect(router.push).toHaveBeenCalledWith(
        "/settings-page?page=resources&view=drive-access",
      );
    });

    it("opens nothing over the page the officer went to meanwhile", async () => {
      let answer: ((given: unknown) => void) | undefined;
      api.POST.mockReturnValue(
        new Promise((resolve) => {
          answer = resolve;
        }),
      );
      await draw(<DriveScreen />);
      await flip(true);
      const { __blur, __refocus } =
        (await import("expo-router")) as unknown as {
          __blur: () => void;
          __refocus: () => void;
        };
      act(() => __blur());
      await act(async () => {
        answer!({ data: { ready: false } });
        await new Promise((resolve) => setTimeout(resolve));
      });
      expect(router.push).not.toHaveBeenCalled();
      act(() => __refocus());
    });

    it("turns off at once, and says nobody's access changed", async () => {
      withAccess({ state: "on" });
      api.DELETE.mockResolvedValue({});
      await draw(<DriveScreen />);
      expect(follow()!.props.value).toBe(true);
      await flip(false);
      expect(api.DELETE).toHaveBeenCalledExactlyOnceWith(
        "/v1/google-drive/access",
      );
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Turned off. Nobody's access in Drive changed.",
        }),
      );
      expect(router.push).not.toHaveBeenCalled();
    });

    it("says how far it has come, then when it last checked", async () => {
      withAccess({
        state: "on",
        updating: true,
        folders_done: 37,
        folders_total: 54,
      });
      await draw(<DriveScreen />);
      expect(screenText(tree!)).toContain("Updating access · 37 of 54 folders");
      act(() => tree!.unmount());
      withAccess({ state: "on", checked_at: new Date().toISOString() });
      await draw(<DriveScreen />);
      expect(screenText(tree!)).toMatch(/Checked today at /);
    });

    it("says what stops it, in the warning color", async () => {
      withAccess({ state: "on", problem: "make_editor" });
      await draw(<DriveScreen />);
      const line = tree!.root.findAll(
        (each) =>
          (each.type as unknown) === "Text" &&
          each.props.children ===
            "Make Frapp an Editor of the folder in Google Drive",
      )[0];
      expect(StyleSheet.flatten(line!.props.style).color).toBe(color.warn);
    });

    it("names a role's email Google won't share with", async () => {
      withAccess({
        state: "on",
        refused: [
          {
            user_id: null,
            role_id: "r-treas",
            role_name: "Treasurer",
            address: "treasurer@example.com",
          },
        ],
      });
      await draw(<DriveScreen />);
      expect(screenText(tree!)).toContain(
        "Google won't share with Treasurer's email",
      );
    });

    it("asks to make Frapp an Editor first, then looks again", async () => {
      api.POST.mockResolvedValueOnce(refused("google_drive.make_editor"));
      await draw(<DriveScreen />);
      await flip(true);
      const said = screenText(tree!);
      expect(said).toContain("Make Frapp an Editor first");
      expect(said).toContain(
        "In Google Drive, change this address from Viewer to Editor.",
      );
      expect(said).toContain("frapp@example.com");
      await press("Copy address");
      expect(vi.mocked(Clipboard.setStringAsync)).toHaveBeenCalledWith(
        "frapp@example.com",
      );
      const opens = tree!.root.findAll(
        (each) =>
          (each.type as unknown) === "Pressable" &&
          each.props.accessibilityLabel === "Open in Google Drive",
      );
      await act(async () => opens[opens.length - 1]!.props.onPress());
      expect(WebBrowser.openBrowserAsync).toHaveBeenCalledWith(
        CONNECTED.connection.folder_url,
      );
      expect(router.push).not.toHaveBeenCalled();

      api.POST.mockResolvedValue({ data: { ready: false } });
      await press("Check again");
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve));
      });
      expect(screenText(tree!)).not.toContain("Make Frapp an Editor first");
      expect(router.push).toHaveBeenCalledWith(
        "/settings-page?page=resources&view=drive-access",
      );
    });

    it("can't be pressed offline", async () => {
      state.offline = true;
      await draw(<DriveScreen />);
      expect(follow()!.props.disabled).toBe(true);
    });

    it("can be turned off in a chat only chapter, and not on", async () => {
      state.chatOnly = true;
      const onPage = (
        <LockedHere value="Read only">
          <DriveScreen />
        </LockedHere>
      );
      await draw(onPage);
      expect(screenText(tree!)).not.toContain(FOLLOW);
      act(() => tree!.unmount());
      withAccess({ state: "on" });
      await draw(onPage);
      expect(follow()!.props.disabled).toBe(false);
    });
  });
});
