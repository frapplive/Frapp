import { render as draw, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["*"] as string[],
  documentsOn: true,
  status: undefined as unknown,
  failed: false,
  disconnect: vi.fn(),
  offline: false,
  folders: [] as unknown[],
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/settings/chapter/resources",
  useSearchParams: () => new URLSearchParams(""),
}));
vi.mock("./who-can", () => ({
  WhoCanGroup: () => <p>Permissions</p>,
  PermissionView: () => null,
}));
vi.mock("../resources/drive-connect", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ConnectDriveDialog: ({ open }: { open: boolean }) =>
    open ? <p>The connect form</p> : null,
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentFolders: () => ({ data: state.folders }),
  useDocumentTypes: () => ({ data: [] }),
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
    useFeatureModule: () => ({
      ready: true,
      on: state.documentsOn,
      canManage: true,
      pending: false,
      set: vi.fn(),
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
    isFetching: false,
    error: new TypeError("Failed to fetch"),
    refetch: vi.fn(),
  }),
  useDisconnectGoogleDrive: () => ({
    mutateAsync: state.disconnect,
    isPending: false,
  }),
}));

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FrappClientProvider } from "@repo/hooks";
import type { ReactNode } from "react";
import { ResourcesPage } from "./resources-page";

const render = (ui: ReactNode) =>
  draw(ui, {
    wrapper: ({ children }) => (
      <QueryClientProvider client={new QueryClient()}>
        <FrappClientProvider client={{} as never} chapterId="c1">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });

const CONNECTED = {
  available: true,
  service_account_email: "frapp@example.iam",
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
  access: null,
};

describe("Settings › Chapter › Resources", () => {
  beforeEach(() => {
    state.permissions = ["*"];
    state.documentsOn = true;
    state.status = CONNECTED;
    state.failed = false;
    state.offline = false;
    state.folders = [
      {
        id: "folder-9",
        name: "Chapter files",
        drive_folder_id: "f1",
        my_level: "manage",
      },
    ];
    state.disconnect.mockReset();
    state.disconnect.mockResolvedValue(undefined);
    toast.mockReset();
  });

  it("names the connected folder under Documents' Tools", () => {
    render(<ResourcesPage />);
    expect(screen.getByRole("tab", { name: "Documents" })).toBeInTheDocument();
    expect(screen.getByText("Google Drive")).toBeInTheDocument();
    expect(screen.getByText("Chapter files")).toBeInTheDocument();
  });

  it("offers no Drive row without chapter_docs:manage", () => {
    state.permissions = ["members:view"];
    render(<ResourcesPage />);
    expect(screen.queryByText("Google Drive")).toBeNull();
  });

  it("disconnects only after asking", async () => {
    render(<ResourcesPage view="drive" />);
    expect(
      screen.getByRole("link", { name: /Open in Google Drive/ }),
    ).toHaveAttribute("target", "_blank");
    // Disconnect is rare, so it sits last in the folder's "...", under a
    // line, never as a loud button on the page (#7900).
    expect(screen.queryByRole("button", { name: "Disconnect" })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "More for Chapter files" }),
    );
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent),
    ).toEqual(["Open in Google Drive", "Disconnect"]);
    await userEvent.click(screen.getByRole("menuitem", { name: "Disconnect" }));
    expect(state.disconnect).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Disconnect" }),
    );
    expect(state.disconnect).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Google Drive disconnected" }),
    );
  });

  it("opens the connected folder's Permissions in Resources", () => {
    render(<ResourcesPage view="drive" />);
    const link = screen.getByRole("link", { name: /Permissions/ });
    expect(link.getAttribute("href")).toBe(
      "/documents?folder=Chapter+files&access=folder-9",
    );
    expect(link.getAttribute("href")).not.toContain("app=");
  });

  it("leaves Permissions out until the viewer can manage the folder", () => {
    state.folders = [
      {
        id: "folder-9",
        name: "Chapter files",
        drive_folder_id: "f1",
        my_level: "edit",
      },
    ];
    render(<ResourcesPage view="drive" />);
    expect(screen.queryByText("Permissions")).toBeNull();
  });

  it("offers Connect while no folder is connected", async () => {
    state.status = { ...CONNECTED, connection: null };
    render(<ResourcesPage view="drive" />);
    await userEvent.click(
      screen.getByRole("button", { name: "Connect Google Drive" }),
    );
    expect(screen.getByText("The connect form")).toBeInTheDocument();
  });

  it("says when the server has no Drive", () => {
    state.status = { ...CONNECTED, available: false, connection: null };
    render(<ResourcesPage view="drive" />);
    expect(
      screen.getByText("Google Drive isn't set up on this server."),
    ).toBeInTheDocument();
  });

  it("says a failed read with a retry", () => {
    state.status = undefined;
    state.failed = true;
    render(<ResourcesPage view="drive" />);
    expect(screen.getByText("Couldn't load Google Drive.")).toBeInTheDocument();
  });
});
