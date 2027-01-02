import {
  act,
  render as draw,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DriveAccess, DriveAccessReview } from "@repo/hooks/drive-access";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Who can open the folder in Google Drive following Frapp (#6598): the switch
 * in Drive's settings, and who would lose and get access, read before it is
 * turned on, in Settings and over Resources. Only the API is stood in for.
 */
const state = vi.hoisted(() => ({
  offline: false,
  chatOnly: false,
  access: null as unknown,
  /** Each call by its method and path; an unnamed one answers nothing. */
  answers: {} as Record<string, () => unknown>,
  call: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", async () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => window.location.pathname,
  useSearchParams: (await import("@/tests/address-search-params"))
    .useAddressSearchParams,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("../settings/who-can", () => ({
  WhoCanGroup: () => null,
  PermissionView: () => null,
}));
vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useChatOnly: () => state.chatOnly,
}));
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: ["*"] } }),
}));
vi.mock("@repo/hooks/use-documents", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDocumentFolders: () => ({ data: [] }),
  useDocumentTypes: () => ({ data: [] }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useFeatureModule: () => ({
    ready: true,
    on: true,
    canManage: true,
    pending: false,
    set: vi.fn(),
  }),
}));
const NAMES: Record<string, string> = {
  "u-casey": "Casey Park",
  "u-jordan": "Jordan Lee",
  "u-alex": "Alex Rivera",
};
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => NAMES[id] ?? null,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { FrappClientProvider, type SettingsPageView } from "@repo/hooks";
import { CLEAR_SEARCH, nothingMatchesLine } from "@repo/validation";
import {
  setAddress,
  useAddressSearchParams,
} from "@/tests/address-search-params";
import { inShell } from "@/tests/in-shell";
import { PageLock } from "../settings/page-lock";
import { ResourcesPage } from "../settings/resources-page";
import { followHistory } from "../shell/screen-history";
import { DriveAccessRecord, DriveRecord } from "./drive-settings";

const SETTINGS = "/settings/chapter/resources?tab=documents";
const DRIVE = `${SETTINGS}&view=drive`;
const REVIEW = `${SETTINGS}&view=drive-access`;

const OFF: DriveAccess = {
  state: "off",
  updating: false,
  folders_done: 0,
  folders_total: 0,
  checked_at: null,
  problem: null,
  problem_folder: null,
  refused: [],
};
const ON: DriveAccess = {
  ...OFF,
  state: "on",
  updating: true,
  folders_done: 37,
  folders_total: 54,
};
const status = () => ({
  available: true,
  service_account_email: "frapp@example.iam",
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
  access: state.access,
});

const folder = (name: string, can: "reader" | "writer" = "reader") => ({
  id: `folder-${name}`,
  name,
  can,
});
type Losing = DriveAccessReview["losing"][number];
const loses = (over: Partial<Losing>): Losing => ({
  kind: "member",
  user_id: null,
  role_id: null,
  role_name: null,
  address: null,
  every_folder: false,
  folders: [],
  view_only: [],
  ...over,
});
const READING: DriveAccessReview = {
  ready: false,
  folders_done: 18,
  folders_total: 54,
  problem: null,
  seen: null,
  losing: [],
  getting: [],
  no_account: [],
};
const READY: DriveAccessReview = {
  ...READING,
  ready: true,
  folders_done: 54,
  seen: "seen-1",
  losing: [
    loses({
      user_id: "u-casey",
      folders: [folder("Finance"), folder("Risk"), folder("Recruitment")],
    }),
    loses({ kind: "link", folders: [folder("Composites")] }),
    loses({ kind: "account", address: "alum@example.com", every_folder: true }),
  ],
  getting: [
    {
      kind: "role",
      id: "r-rec",
      name: "Recruitment Chair",
      color: null,
      user_ids: ["u-alex", "u-casey"],
      email: null,
      every_folder: false,
      folders: [folder("Recruitment", "writer"), folder("Bylaws")],
    },
  ],
  no_account: [
    {
      user_id: "u-jordan",
      role_id: null,
      role_name: "Vice President",
      address: null,
    },
  ],
};

const refusal = (statusCode: number, code: string, message: string) => ({
  error: { statusCode, code, message },
});
const answerTo = (method: string) => (path: string, options: unknown) => {
  const key = `${method} ${path}`;
  state.call(key, (options as { body?: unknown } | undefined)?.body);
  return Promise.resolve(state.answers[key]?.() ?? {});
};
const client = {
  GET: (path: string, options: unknown) => {
    if (path !== "/v1/google-drive") return answerTo("GET")(path, options);
    return Promise.resolve({ data: status(), response: { ok: true } });
  },
  POST: answerTo("POST"),
  DELETE: answerTo("DELETE"),
};
const ASK = "POST /v1/google-drive/access/review";
const READ = "GET /v1/google-drive/access/review";
const TURN_ON = "POST /v1/google-drive/access";
const TURN_OFF = "DELETE /v1/google-drive/access";

function Providers({ children }: { children: ReactNode }) {
  const [cache] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={cache}>
      <FrappClientProvider client={client as never} chapterId="c1">
        {children}
      </FrappClientProvider>
    </QueryClientProvider>
  );
}
const render = (ui: ReactNode) => draw(ui, { wrapper: Providers });

/** The page as the Settings window draws it: whatever the address names. */
function PageAtAddress() {
  const view = useAddressSearchParams().get("view");
  useEffect(() => followHistory(), []);
  return (
    <ResourcesPage
      key={view}
      view={(view ?? undefined) as SettingsPageView | undefined}
    />
  );
}
const renderAt = (address: string) => {
  setAddress(address);
  return render(<PageAtAddress />);
};

const follows = () =>
  screen.findByRole("switch", { name: "Access in Drive follows Frapp" });
const list = (name: string) => screen.findByRole("list", { name });
const turnOn = () => screen.getByRole("button", { name: "Turn on" });

beforeEach(() => {
  state.offline = false;
  state.chatOnly = false;
  state.access = OFF;
  state.answers = { [ASK]: () => ({ data: READY }) };
  state.call.mockReset();
  toast.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe("Access in Drive follows Frapp, the switch", () => {
  it("is off, and opens the review, whose Back is Google Drive", async () => {
    renderAt(SETTINGS);
    await userEvent.click(
      await screen.findByRole("button", { name: "Google Drive" }),
    );
    expect(window.location.search).toBe("?tab=documents&view=drive");
    expect(await follows()).not.toBeChecked();
    await userEvent.click(await follows());
    expect(
      await screen.findByRole("heading", { name: "Review access in Drive" }),
    ).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=documents&view=drive-access");
    await userEvent.click(screen.getByRole("button", { name: "Google Drive" }));
    expect(await follows()).not.toBeChecked();
    expect(window.location.search).toBe("?tab=documents&view=drive");
    await userEvent.click(screen.getByRole("button", { name: "Documents" }));
    expect(await screen.findByText("Chapter files")).toBeInTheDocument();
    expect(window.location.search).toBe("?tab=documents");
    expect(state.call).not.toHaveBeenCalledWith(TURN_ON, expect.anything());
  });

  it("asks for Editor first, and goes on once Frapp is one", async () => {
    state.answers[ASK] = () =>
      refusal(409, "google_drive.make_editor", "Change it to Editor.");
    renderAt(DRIVE);
    await userEvent.click(await follows());
    const dialog = await screen.findByRole("dialog", {
      name: "Make Frapp an Editor first",
    });
    expect(dialog).toHaveTextContent(
      "In Google Drive, change this address from Viewer to Editor.",
    );
    expect(dialog).toHaveTextContent("frapp@example.iam");
    expect(
      within(dialog).getByRole("button", { name: "Copy address" }),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Open in Google Drive" }),
    ).toHaveAttribute("href", "https://drive.google.com/drive/folders/f1");

    const again = within(dialog).getByRole("button", { name: "Check again" });
    await userEvent.click(again);
    expect(
      screen.getByRole("dialog", { name: "Make Frapp an Editor first" }),
    ).toBeInTheDocument();
    state.answers[ASK] = () => ({ data: READY });
    await userEvent.click(again);
    expect(await list("Losing access")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    ["how far it has come", ON, "Updating access · 37 of 54 folders", false],
    [
      "when it last checked",
      { ...ON, updating: false, checked_at: new Date().toISOString() },
      /^Checked today at /,
      false,
    ],
    [
      "what stops it",
      { ...ON, updating: false, problem: "make_editor" as const },
      "Make Frapp an Editor of the folder in Google Drive",
      true,
    ],
  ])("is on, and says %s", async (_, access, line, warns) => {
    state.access = access;
    renderAt(DRIVE);
    expect(await follows()).toBeChecked();
    expect(
      screen.getByText(line).classList.contains("ui-row-meta--tone-warn"),
    ).toBe(warns);
  });

  it("turns off at once", async () => {
    state.access = { ...ON, updating: false };
    renderAt(DRIVE);
    await userEvent.click(await follows());
    expect(state.call).toHaveBeenCalledWith(TURN_OFF, undefined);
    await waitFor(async () => expect(await follows()).not.toBeChecked());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Turned off. Nobody's access in Drive changed.",
      }),
    );
  });

  it("can't be pressed offline", async () => {
    state.offline = true;
    renderAt(DRIVE);
    expect(await follows()).toBeDisabled();
  });

  it("can only be turned off where the chapter is chat only", async () => {
    state.chatOnly = true;
    const view = renderAt(DRIVE);
    await screen.findByText("Chapter files");
    expect(screen.queryByRole("switch")).toBeNull();
    view.unmount();
    state.access = ON;
    setAddress(DRIVE);
    // As the Settings window draws it, with the whole page locked.
    render(
      <PageLock page="resources">
        <PageAtAddress />
      </PageLock>,
    );
    expect(await follows()).toBeEnabled();
  });
});

describe("Review access in Drive", () => {
  it("says how far it has read, then draws the lists", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    state.answers[ASK] = () => ({ data: READING });
    state.answers[READ] = () => ({ data: READY });
    renderAt(REVIEW);
    await screen.findAllByText("18 of 54 folders");
    expect(turnOn()).toBeDisabled();
    expect(turnOn()).toHaveAccessibleDescription("18 of 54 folders");
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    expect(await list("Losing access")).toBeInTheDocument();
    expect(turnOn()).toBeEnabled();
  });

  it("names who loses it, who gets it and who has no Google account", async () => {
    renderAt(REVIEW);
    const losing = await list("Losing access");
    expect(
      within(losing)
        .getAllByRole("listitem")
        .map((row) => row.textContent),
    ).toEqual([
      expect.stringContaining("Casey Park"),
      expect.stringContaining("Anyone with the linkComposites"),
      expect.stringContaining("alum@example.comNot a member · Every folder"),
    ]);
    expect(
      screen.getByRole("heading", { name: "Losing access" }).closest("section"),
    ).toHaveTextContent(/^Losing access3/);
    const getting = await list("Getting access");
    // jsdom lays nothing out: what is checked is that a row's folders drop
    // under its name where the pane is narrow.
    expect(
      within(getting)
        .getAllByRole("listitem")
        .find((row) => row.textContent?.includes("2 folders"))?.className,
    ).toContain("fr:flex-wrap");
    expect(getting).toHaveTextContent("2 members");
    expect(getting).toHaveTextContent("2 folders");
    expect(await list("No Google account")).toHaveTextContent(
      "Jordan LeeVice President",
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("opens a row's folders, and gives the focus back", async () => {
    renderAt(REVIEW);
    // A row whose line names every folder opens nothing.
    await list("Losing access");
    expect(
      screen.queryByRole("button", { name: "Anyone with the link" }),
    ).toBeNull();
    const row = screen.getByRole("button", { name: "Recruitment Chair" });
    await userEvent.click(row);
    const folders = await screen.findByRole("dialog", {
      name: "Recruitment Chair",
    });
    expect(
      within(folders)
        .getAllByRole("listitem")
        .map((each) => each.textContent),
    ).toEqual(["RecruitmentEdit", "BylawsView"]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(row).toHaveFocus();
    await userEvent.click(row);
    await userEvent.click(row);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says when nobody loses it and everyone already has it", async () => {
    state.answers[ASK] = () => ({
      data: { ...READY, losing: [], getting: [], no_account: [] },
    });
    renderAt(REVIEW);
    expect(await screen.findByText("Nobody loses access.")).toBeInTheDocument();
    expect(
      screen.getByText("Everyone already has the right access."),
    ).toBeInTheDocument();
    expect(screen.queryByText("No Google account")).toBeNull();
    expect(turnOn()).toBeEnabled();
  });

  it("searches a long list, and leaves out what has no match", async () => {
    state.answers[ASK] = () => ({
      data: {
        ...READY,
        losing: Array.from({ length: 150 }, (_, at) =>
          loses({
            kind: "account",
            address: `person${at}@example.com`,
            folders: [folder("Finance")],
          }),
        ),
      },
    });
    renderAt(REVIEW);
    expect(
      within(await list("Losing access")).getAllByRole("listitem"),
    ).toHaveLength(150);
    const search = screen.getByRole("searchbox", { name: "Search" });
    await userEvent.type(search, "person149");
    await waitFor(async () =>
      expect(
        within(await list("Losing access")).getAllByRole("listitem"),
      ).toHaveLength(1),
    );
    expect(screen.queryByText("Getting access")).toBeNull();
    await userEvent.clear(search);
    await userEvent.type(search, "zebra");
    expect(screen.queryByText("Losing access")).toBeNull();
    await userEvent.click(
      within(
        screen.getByText(nothingMatchesLine("zebra")).parentElement!,
      ).getByRole("button", { name: CLEAR_SEARCH }),
    );
    expect(await list("Getting access")).toBeInTheDocument();
  });

  it("says what stops it with Try again, and offers no Turn on", async () => {
    state.answers[ASK] = () => ({
      data: { ...READING, problem: "shared_drive" },
    });
    renderAt(REVIEW);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Connect a folder that isn't in a shared drive",
    );
    expect(screen.queryByRole("button", { name: "Turn on" })).toBeNull();
    state.answers[ASK] = () => ({ data: READY });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await list("Losing access")).toBeInTheDocument();
  });

  it("turns on, and goes back to how it is going", async () => {
    state.answers[TURN_ON] = () => {
      state.access = ON;
      return { data: ON };
    };
    renderAt(DRIVE);
    await userEvent.click(await follows());
    await list("Losing access");
    await userEvent.click(turnOn());
    expect(
      await screen.findByText("Updating access · 37 of 54 folders"),
    ).toBeInTheDocument();
    expect(state.call).toHaveBeenCalledWith(TURN_ON, { seen: "seen-1" });
    expect(await follows()).toBeChecked();
    expect(window.location.search).toBe("?tab=documents&view=drive");
  });

  it("goes back to Google Drive when it is already on, as its link is opened", async () => {
    state.access = ON;
    const { rerender } = renderAt(DRIVE);
    expect(await follows()).toBeChecked();
    // Opened afresh with what Drive's settings read still at hand.
    rerender(<p>Chat</p>);
    setAddress(REVIEW);
    rerender(<PageAtAddress />);
    expect(await follows()).toBeChecked();
    expect(window.location.search).toBe("?tab=documents&view=drive");
  });

  it("shows the new list when access changed under it", async () => {
    renderAt(REVIEW);
    await list("Losing access");
    state.answers[TURN_ON] = () =>
      refusal(409, "google_drive.access_changed", "It changed.");
    state.answers[ASK] = () => ({
      data: {
        ...READY,
        seen: "seen-2",
        losing: [loses({ user_id: "u-alex", every_folder: true })],
      },
    });
    await userEvent.click(turnOn());
    expect(
      await within(await list("Losing access")).findByText("Alex Rivera"),
    ).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Access has changed. Look at the list again.",
      }),
    );
    state.answers[TURN_ON] = () => ({ data: ON });
    await userEvent.click(turnOn());
    expect(state.call).toHaveBeenLastCalledWith(TURN_ON, { seen: "seen-2" });
  });
});

describe("Over Resources, for an officer without that Settings page", () => {
  it("has an address of its own, and Back is Google Drive", async () => {
    inShell({
      at: "/documents?panel=drive",
      draw: ({ address }) => {
        const panel = new URL(address, "https://x").searchParams.get("panel");
        if (panel === "drive-access") return <DriveAccessRecord />;
        return panel === "drive" ? <DriveRecord /> : <p>Resources</p>;
      },
      wrapper: Providers,
    });
    await userEvent.click(await follows());
    expect(await list("Losing access")).toBeInTheDocument();
    expect(window.location.search).toBe("?panel=drive-access");
    await userEvent.click(
      screen.getByRole("button", { name: "Back to Google Drive" }),
    );
    expect(await follows()).not.toBeChecked();
    expect(window.location.search).toBe("?panel=drive");
  });
});
