import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Link, useOpen } from "@repo/ui/web/page-move";
import { Popover } from "@repo/ui/web/popover";
import { goBack, goForward, inShell } from "@/tests/in-shell";
import { boxCode } from "../shell/box-views";
import { memberAddress } from "../shell/pages";
import { Pane } from "../ui/pane";

const state = vi.hoisted(() => ({
  permissions: undefined as string[] | undefined,
  council: false,
  /** The grants this browser kept, for the list alone. */
  kept: undefined as string[] | undefined,
  meKnown: true,
  logsBroken: false,
  roleGone: false,
  failed: undefined as unknown,
  retry: vi.fn(),
  warm: vi.fn(),
  scrollWithin: vi.fn(),
  save: vi.fn(async () => true as const),
  ring: undefined as string | undefined,
  chatOnly: false,
  /** A meeting is being recorded in this window. */
  recording: false,
}));

vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("../shell/recording-row", () => ({
  RecordingRow: ({ onOpen }: { onOpen: (href: string) => void }) =>
    state.recording ? (
      <button onClick={() => onOpen("/events?event=e1")}>Recording</button>
    ) : null,
}));
// The window reads where it is from the address (#7605): here, jsdom's own,
// which the router moves as Next's would.
vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: (href: string) => window.history.pushState(null, "", href),
    replace: (href: string) => window.history.replaceState(null, "", href),
  }),
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useCurrentUser: () => ({
      data: state.meKnown ? { display_name: "Elias Brandt" } : undefined,
      isError: false,
    }),
    useMemberDisplayNames: () => ({ nameFor: () => "Cole Hartman" }),
    useViewerUserId: () => "me",
    useWarmSettingsPages: () => state.warm,
    useChatOnly: () => state.chatOnly,
    useMyReleaseRing: () => ({ data: state.ring }),
    useSettingsPages: () => {
      const listing = (permissions: string[] | undefined) => {
        const context = {
          permissions,
          platform: "web" as const,
          aiAvailable: true,
          council: state.council,
          isModuleEnabled: () => true,
          newSettings: true,
        };
        const pages = actual.settingsPagesFor(context);
        return { pages, context, still: pages };
      };
      return {
        ...listing(state.permissions),
        list: listing(state.permissions ?? state.kept),
        ready: state.permissions !== undefined,
        failed: state.failed,
        retry: state.retry,
        retrying: false,
      };
    },
  };
});

vi.mock("@repo/hooks/shell-look", () => ({
  useShellLook: () => ({ chapter: { name: "Northfield" } }),
}));

// The built pages read the API; their own specs draw them. Here each is a
// stand-in that says which page is open.
vi.mock("../shell/read-only-row", () => ({
  ReadOnlyRow: () => <p>read only row</p>,
}));
// Two fields of its own: one that saves as it is left, and one that doesn't.
vi.mock("./notifications-page", async () => {
  const { SavedNumberRow } = await import("./saved-field");
  return {
    NotificationsPage: () => (
      <>
        <p>notifications page</p>
        <input aria-label="A plain field" defaultValue="West" />
        <SavedNumberRow title="Days" value="7" onSave={state.save} />
      </>
    ),
  };
});
vi.mock("./chapter-chat-page", () => ({
  ChapterChatPage: ({ view }: { view?: string }) => (
    <p>{view ? `chapter chat page: ${view}` : "chapter chat page"}</p>
  ),
}));
vi.mock("./resources-page", () => ({
  ResourcesPage: () => <p>resources page</p>,
}));
vi.mock("./meetings-page", () => ({
  MeetingsPage: () => <p>meetings page</p>,
}));
vi.mock("./points-page", () => ({
  PointsPage: () => <p>points page</p>,
}));
// Its rows are drawn at once, as they are when the page's reads are cached.
vi.mock("./recruitment-page", async () => {
  const { useState } = await import("react");
  const { ScrollToSetting } = await import("./scroll-to-setting");
  function RecruitmentPage() {
    const [inner, setInner] = useState(false);
    if (inner) return <p>recruitment inner page</p>;
    return (
      <>
        <button type="button" onClick={() => setInner(true)}>
          recruitment page
        </button>
        <div data-setting="card-channel" />
        <ScrollToSetting />
      </>
    );
  }
  return { RecruitmentPage };
});
vi.mock("@repo/ui/web/scroll-within", () => ({
  scrollWithin: state.scrollWithin,
}));
vi.mock("./chapter-intelligence-page", () => ({
  ChapterIntelligencePage: () => <p>chapter intelligence page</p>,
}));
vi.mock("./billing-page", () => ({
  BillingPage: () => <p>billing page</p>,
}));
vi.mock("./logs-page", () => ({
  LogsPage: () => {
    if (state.logsBroken) throw new Error("Logs broke");
    return (
      <>
        <p>logs page</p>
        <Link href="/settings/chapter/billing">A line about billing</Link>
        <Link href="/settings/chapter/roles?view=role&item=r-1">
          A line about a role
        </Link>
        <Link href={memberAddress("u1")}>A line about a member</Link>
        <Link href={memberAddress("u1")}>A line about a member</Link>
        <Link href="/rush">A line about a place</Link>
      </>
    );
  },
}));
vi.mock("../directory/member-card", () => ({
  MemberCard: ({ onClose }: { onClose: () => void }) => {
    const open = useOpen();
    return (
      <>
        <button type="button">Copy email</button>
        <button
          type="button"
          onClick={() => {
            onClose();
            open("/chat?channel=dm-1", "side");
          }}
        >
          Message
        </button>
        <button type="button" onClick={onClose}>
          Close card
        </button>
      </>
    );
  },
}));
vi.mock("../directory/use-chapter-directory", () => ({
  useChapterDirectory: () => ({}),
}));
vi.mock("./roles-page", async () => {
  const { ViewFallback, ViewHead } = await import("./roles-parts");
  const { useLevels } = await import("./use-levels");
  function RolesPage({ view, item }: { view?: string; item?: string }) {
    const levels = useLevels();
    if (view && state.roleGone)
      return (
        <ViewFallback
          state="gone"
          data={{} as never}
          what="role"
          backTo="Roles and permissions"
          onBack={() => levels.back()}
        />
      );
    return view ? (
      <>
        <ViewHead
          backTo="Roles and permissions"
          onBack={() => levels.back()}
          title={`role ${item}`}
        />
        <button type="button" onClick={() => levels.open("tier", "t-1")}>
          Its tier
        </button>
        <button
          type="button"
          onClick={() => {
            state.roleGone = true;
            levels.back();
          }}
        >
          Delete it
        </button>
      </>
    ) : (
      <p>roles page</p>
    );
  }
  return { RolesPage };
});
vi.mock("../root/frapp-error", () => ({
  FrappError: ({ retry }: { retry: () => void }) => (
    <button type="button" onClick={retry}>
      Draw it again
    </button>
  ),
}));
vi.mock("./reports-page", () => ({
  ReportsPage: () => <p>reports page</p>,
}));
vi.mock("./calendar-page", () => ({
  CalendarPage: () => <p>calendar page</p>,
}));
vi.mock("./linked-apps-page", () => ({
  LinkedAppsPage: () => <p>linked apps page</p>,
}));
vi.mock("./intelligence-page", () => ({
  IntelligencePage: () => <p>intelligence page</p>,
}));
vi.mock("./account-page", () => ({
  AccountPage: () => <p>account page</p>,
}));
vi.mock("./devices-page", () => ({
  DevicesPage: () => <p>devices page</p>,
}));
vi.mock("./chat-page", async () => {
  const { useState } = await import("react");
  // A page with a page of its own opened from a row (state, not the address).
  function ChatPage({ view }: { view?: string }) {
    const [inner, setInner] = useState(false);
    return inner ? (
      <p>chat inner page</p>
    ) : (
      <button type="button" onClick={() => setInner(true)}>
        {view ? `chat page: ${view}` : "chat page"}
      </button>
    );
  }
  return { ChatPage };
});

import { BUILT_SETTINGS_PAGES } from "@repo/hooks";
import { AnalyticsContext } from "@/lib/providers/analytics-provider";
import { dropAllKeptDrafts } from "@repo/hooks/kept-drafts";
import { GateOpenProvider } from "@repo/hooks/kept-gate";
import {
  KeptShellContextProvider,
  keptShellFrom,
} from "@repo/hooks/kept-shell";
import { PageLoading } from "./page-loading";
import { BUILT_PAGE_VIEWS } from "./settings-page-views";
import { SettingsWindow } from "./settings-window";

const MEMBER = ["members:view"];
const CHAIR = ["members:view", "channels:manage"];

const focused = () => document.activeElement as HTMLElement;

function list() {
  return within(screen.getByRole("navigation", { name: "Settings" }));
}

/** The Settings window (R12You, R12Member, R12Chair, R12Search), as drawn. */
describe("the Settings window", () => {
  // Each page's code is here, as it is once the app has been idle, so a page
  // draws at once (`shell/page-code.tsx`).
  beforeAll(async () => {
    for (const { warm } of Object.values(BUILT_PAGE_VIEWS)) await warm();
  });
  beforeEach(() => {
    state.permissions = MEMBER;
    state.council = false;
    state.kept = undefined;
    state.meKnown = true;
    state.logsBroken = false;
    state.roleGone = false;
    state.failed = undefined;
    state.ring = undefined;
    state.chatOnly = false;
    state.recording = false;
    vi.unstubAllEnvs();
    state.retry.mockReset();
    state.warm.mockReset();
    window.history.replaceState(null, "", "/");
    dropAllKeptDrafts();
  });

  it("gives a member the seven pages under User, opened at the first (R12Member)", () => {
    render(<SettingsWindow area="personal" />);
    const pages = list()
      .getAllByRole("button")
      .map((row) => row.textContent);
    expect(pages).toEqual([
      "Notifications",
      "Chat",
      "Appearance",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
      "Signed-in devices",
    ]);
    expect(
      list().getByRole("heading", {
        level: 2,
        name: "Your settings Elias Brandt",
      }),
    ).toBeInTheDocument();
    expect(list().queryByText("Chapter")).toBeNull();
    expect(
      screen.getByRole("heading", { level: 1, name: "Notifications" }),
    ).toBeInTheDocument();
    expect(
      list().getByRole("button", { name: "Notifications" }),
    ).toHaveAttribute("aria-current", "page");
  });

  it("draws Linked apps, Frapp Intelligence and Account in the new look (3F3, #7445)", () => {
    render(<SettingsWindow area="personal" slug="linked-apps" />);
    expect(screen.getByText("linked apps page")).toBeInTheDocument();
    expect(screen.queryByText(/Each of these opens/)).toBeNull();
  });

  it("draws Signed-in devices under Your settings (#6564)", () => {
    render(<SettingsWindow area="personal" slug="devices" />);
    expect(screen.getByText("devices page")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: "Signed-in devices" }),
    ).toBeInTheDocument();
  });

  it("draws a built page in its new look (3F2, #7444)", () => {
    render(<SettingsWindow area="personal" slug="chat" />);
    expect(screen.getByText("chat page")).toBeInTheDocument();
    expect(screen.queryByText(/Each of these opens/)).toBeNull();
  });

  it("opens a match on a built page there, and others where they are today", async () => {
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "quiet",
    );
    await userEvent.click(screen.getByRole("button", { name: /Quiet hours/ }));
    expect(window.location.pathname + window.location.search).toBe(
      "/settings/notifications",
    );
    // The search clears, so the page shows even when it was already open.
    expect(screen.getByPlaceholderText("Search settings")).toHaveValue("");
    expect(screen.getByText("notifications page")).toBeInTheDocument();
  });

  it("opens a search for a page's list on the list (?view=)", async () => {
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "unblock",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /Blocked members/ }),
    );
    expect(window.location.pathname + window.location.search).toBe(
      "/settings/chat?view=blocked",
    );
  });

  it("hands the page the list its address names", () => {
    render(<SettingsWindow area="personal" slug="chat" view="blocked" />);
    expect(screen.getByText("chat page: blocked")).toBeInTheDocument();
  });

  it("gives a council its profile, billing, Roles and Logs under Chapter (#7695)", () => {
    state.permissions = ["*"];
    state.council = true;
    render(<SettingsWindow area="personal" />);
    // The User pages, then the council's own: what its routes serve.
    expect(
      list()
        .getAllByRole("button")
        .map((button) => button.textContent),
    ).toEqual([
      "Notifications",
      "Chat",
      "Appearance",
      "Linked apps",
      "Frapp Intelligence",
      "Account",
      "Signed-in devices",
      "Council profile",
      "Plan and billing",
      "Roles and permissions",
      "Logs",
    ]);
  });

  it("calls nothing someone else's until the grants answer", () => {
    state.permissions = undefined;
    render(<SettingsWindow area="chapter" slug="roles" />);
    expect(screen.queryByText(/Your role can't/)).toBeNull();
    expect(
      screen.getByRole("status", { name: "Loading your settings" }),
    ).toBeInTheDocument();
    // The address says which page is coming.
    expect(
      screen.getByRole("heading", { level: 1, name: "Roles and permissions" }),
    ).toBeInTheDocument();
  });

  // #9423: the list is there at once; what it opens waits for the check.
  it("lists what this browser kept while the check is out, and opens no page", async () => {
    state.permissions = undefined;
    state.kept = ["*"];
    state.failed = new TypeError("Failed to fetch");
    const at = (gateOpen: boolean) => (
      <GateOpenProvider value={gateOpen}>
        <SettingsWindow area="chapter" slug="logs" />
      </GateOpenProvider>
    );
    const { rerender } = render(at(false));
    expect(list().getByRole("button", { name: "Logs" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Logs" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("logs page")).toBeNull();
    // The check says its own failure.
    expect(screen.queryByRole("alert")).toBeNull();

    // The live grants took the page away since: the list and the page follow.
    state.permissions = MEMBER;
    state.failed = undefined;
    rerender(at(true));
    expect(list().queryByRole("button", { name: "Logs" })).toBeNull();
    expect(screen.queryByText("logs page")).toBeNull();
    expect(screen.getByText(/Your role can't/)).toBeInTheDocument();
  });

  it("opens no page of your own before the check either, and keeps your name", () => {
    state.meKnown = false;
    const me = { id: "u1", display_name: "Elias Brandt", avatar_url: null };
    render(
      <KeptShellContextProvider value={keptShellFrom(() => undefined, me)}>
        <GateOpenProvider value={false}>
          <SettingsWindow area="personal" slug="account" />
        </GateOpenProvider>
      </KeptShellContextProvider>,
    );
    expect(screen.queryByText("account page")).toBeNull();
    expect(
      list().getByRole("heading", { name: "Your settings Elias Brandt" }),
    ).toBeInTheDocument();
  });

  it("keeps the list and Close when a page breaks, and draws it again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    state.permissions = ["*"];
    state.logsBroken = true;
    render(<SettingsWindow area="chapter" slug="logs" />);
    expect(list().getByRole("button", { name: "Logs" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close settings" }),
    ).toBeInTheDocument();
    state.logsBroken = false;
    await userEvent.click(
      screen.getByRole("button", { name: "Draw it again" }),
    );
    expect(screen.getByText("logs page")).toBeInTheDocument();
    vi.restoreAllMocks();
  });

  it("asks for the open page's code, and a row's as the pointer means it", async () => {
    const asked = (id: "chat" | "account" | "notifications") =>
      vi.spyOn(BUILT_PAGE_VIEWS[id]!, "warm");
    const [chat, account, notifications] = [
      asked("chat"),
      asked("account"),
      asked("notifications"),
    ];
    render(<SettingsWindow area="personal" slug="chat" />);
    expect(chat).toHaveBeenCalled();
    expect(account).not.toHaveBeenCalled();
    act(() => list().getByRole("button", { name: "Account" }).focus());
    expect(account).toHaveBeenCalled();
    expect(notifications).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  // #7838: a grants read that gave up would otherwise hold the skeleton,
  // and the move timer with it, for good.
  it("says a failed grants read with Try again in place of the skeleton", async () => {
    state.permissions = undefined;
    state.failed = new TypeError("Failed to fetch");
    render(<SettingsWindow area="chapter" slug="members" />);
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(
      screen.queryByRole("status", { name: "Loading your settings" }),
    ).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.retry).toHaveBeenCalledTimes(1);
  });

  it("still opens a page of Your settings when the grants read failed", () => {
    state.permissions = undefined;
    state.failed = new TypeError("Failed to fetch");
    render(<SettingsWindow area="personal" slug="notifications" />);
    expect(screen.getByText("notifications page")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("has a view for every page built in the new look, and only those", () => {
    expect(Object.keys(BUILT_PAGE_VIEWS).sort()).toEqual(
      [...BUILT_SETTINGS_PAGES].sort(),
    );
  });

  it("opens a chair's one area from the chapter's door (R12Chair)", () => {
    state.permissions = CHAIR;
    render(<SettingsWindow area="chapter" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Chapter chat" }),
    ).toBeInTheDocument();
    expect(
      list().getByRole("heading", {
        level: 2,
        name: "Chapter settings Northfield",
      }),
    ).toBeInTheDocument();
    // Chat is built in the new look (3F7, #7449): its own spec draws it.
    expect(screen.getByText("chapter chat page")).toBeInTheDocument();
  });

  // #7573: the clusters are named, not split by bare rules, and no two
  // rows share a name.
  it("gives an exec all twenty-one, under named Chapter clusters (R12You)", () => {
    state.permissions = ["*"];
    const { container } = render(
      <SettingsWindow area="chapter" slug="points" />,
    );
    // The twenty-one pages.
    const rows = list()
      .getAllByRole("button")
      .map((row) => row.textContent);
    expect(rows).toHaveLength(21);
    expect(new Set(rows).size).toBe(21);
    expect(container.ownerDocument.querySelectorAll("nav hr")).toHaveLength(0);
    expect(
      list()
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["General", "People", "Features", "Records"]);
    expect(
      screen.getByRole("heading", { level: 1, name: "Points and hours" }),
    ).toBeInTheDocument();
    expect(screen.getByText("points page")).toBeInTheDocument();
  });

  it("opens a page whose settings are all outside chat on the Read only row (#8877)", () => {
    state.permissions = ["*"];
    const paid = render(<SettingsWindow area="chapter" slug="points" />);
    expect(screen.queryByText("read only row")).toBeNull();
    paid.unmount();
    state.chatOnly = true;
    const { unmount } = render(<SettingsWindow area="chapter" slug="points" />);
    expect(screen.getByText("read only row")).toBeInTheDocument();
    unmount();
    render(<SettingsWindow area="chapter" slug="billing" />);
    expect(screen.queryByText("read only row")).toBeNull();
  });

  it("goes back to the top of the open page when the list opens it again", async () => {
    state.permissions = MEMBER;
    render(<SettingsWindow area="personal" slug="chat" />);
    await userEvent.click(screen.getByRole("button", { name: "chat page" }));
    expect(screen.getByText("chat inner page")).toBeInTheDocument();
    // The same address: only the window can tell the page to start over.
    await userEvent.click(list().getByRole("button", { name: "Chat" }));
    expect(window.location.pathname + window.location.search).toBe(
      "/settings/chat",
    );
    expect(
      screen.getByRole("button", { name: "chat page" }),
    ).toBeInTheDocument();
  });

  it("opens a page from the list at its own address", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    await userEvent.click(
      list().getByRole("button", { name: "Roles and permissions" }),
    );
    expect(window.location.pathname + window.location.search).toBe(
      "/settings/chapter/roles",
    );
  });

  it("says so at a page the viewer has nothing on", () => {
    render(<SettingsWindow area="chapter" slug="roles" />);
    expect(
      screen.getByText("Your role can't change anything on this page."),
    ).toBeInTheDocument();
  });

  it("searches settings, titled by the count, the pages it names first (R12Search)", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "points",
    );
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toMatch(/^\d+ results$/);
    const yours = screen.getByRole("heading", { name: "Your settings" });
    const chapter = screen.getByRole("heading", { name: "Chapter settings" });
    // The groups keep one order while typing, and the page leads its group.
    expect(
      yours.compareDocumentPosition(chapter) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    const rows = screen
      .getAllByRole("button")
      .map((button) => button.getAttribute("aria-label") ?? button.textContent);
    expect(rows.indexOf("Points and hours")).toBeLessThan(
      rows.indexOf("Points goal"),
    );
    // A tab the page's name already says isn't said twice.
    expect(screen.queryByText("Points and hours · Points")).toBeNull();
  });

  it("reports each search once it ends, by its shape only", async () => {
    const track = vi.fn();
    render(
      <AnalyticsContext.Provider value={track}>
        <SettingsWindow area="personal" />
      </AnalyticsContext.Provider>,
    );
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "quiet",
    );
    expect(track).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: /Quiet hours/ }));
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith(
      "settings-searched",
      expect.objectContaining({
        surface: "window",
        query_length: 5,
        opened_kind: "setting",
        opened_id: "quiet-hours",
      }),
    );
  });

  // #7573: the search stays put while the list scrolls under it.
  it("keeps search outside the list's scroller", () => {
    state.permissions = ["*"];
    const { container } = render(<SettingsWindow area="personal" />);
    const scroller = container.ownerDocument.querySelector(
      "[data-settings-list-scroll]",
    );
    expect(scroller).not.toBeNull();
    expect(
      scroller!.contains(screen.getByPlaceholderText("Search settings")),
    ).toBe(false);
    expect(
      scroller!.contains(list().getByRole("button", { name: "Account" })),
    ).toBe(true);
    // Only the list scrolls: the nav itself doesn't, or search would go
    // with it.
    expect(scroller).toHaveClass("fr:overflow-y-auto");
    expect(
      screen.getByRole("navigation", { name: "Settings" }),
    ).not.toHaveClass("fr:overflow-y-auto");
  });

  it("says when nothing matches", async () => {
    render(<SettingsWindow area="personal" />);
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "zzqx",
    );
    expect(
      screen.getByText("No settings match. Try another word."),
    ).toBeInTheDocument();
  });

  // #7605: a switch inside the window never asks the web server for a page.
  describe("at a Settings address", () => {
    it("opens another page in place", async () => {
      state.permissions = ["*"];
      window.history.replaceState(null, "", "/settings/chat");
      const { rerender } = render(
        <SettingsWindow area="personal" slug="chat" />,
      );
      await userEvent.click(list().getByRole("button", { name: "Logs" }));
      expect(window.location.pathname).toBe("/settings/chapter/logs");
      // Next re-renders on the move; the server's props stay where they were.
      rerender(<SettingsWindow area="personal" slug="chat" />);
      expect(list().getByRole("button", { name: "Logs" })).toHaveAttribute(
        "aria-current",
        "page",
      );
    });

    it("reads the page and its list from the address, not the props", () => {
      window.history.replaceState(null, "", "/settings/chat?view=blocked");
      render(<SettingsWindow area="personal" slug="notifications" />);
      expect(screen.getByText("chat page: blocked")).toBeInTheDocument();
    });

    it("follows Back to a page it opened earlier", async () => {
      window.history.replaceState(null, "", "/settings/chat");
      const { rerender } = render(
        <SettingsWindow area="personal" slug="chat" />,
      );
      await userEvent.click(
        list().getByRole("button", { name: "Notifications" }),
      );
      rerender(<SettingsWindow area="personal" slug="chat" />);
      expect(screen.getByText("notifications page")).toBeInTheDocument();
      window.history.replaceState(null, "", "/settings/chat");
      rerender(<SettingsWindow area="personal" slug="chat" />);
      expect(
        screen.getByRole("button", { name: "chat page" }),
      ).toBeInTheDocument();
    });

    it("opens a search match in place", async () => {
      window.history.replaceState(null, "", "/settings/notifications");
      render(<SettingsWindow area="personal" slug="notifications" />);
      await userEvent.type(screen.getByRole("searchbox"), "blocked");
      await userEvent.click(
        screen.getAllByRole("button", { name: /blocked/i })[0]!,
      );
      expect(window.location.pathname).toBe("/settings/chat");
    });
  });

  // #7605: a page's reads start before the member gets there.
  // #8859: the list kept its full width in a 375px window and left the page
  // 56 pixels, so no setting could be reached.
  describe("in a phone's window", () => {
    const at = (address: string) => {
      window.history.replaceState(null, "", address);
      return render(<SettingsWindow area="personal" />);
    };
    const theList = () =>
      screen.queryByRole("navigation", { name: "Settings" });
    const title = () => screen.queryByRole("heading", { level: 1 });
    const back = () => screen.getByRole("button", { name: "Back to Settings" });

    beforeEach(() => {
      state.permissions = ["*"];
      vi.stubGlobal("innerWidth", 375);
      return () => vi.unstubAllGlobals();
    });

    it("shows the list alone, with no page opened behind it", () => {
      at("/settings");
      expect(theList()).toBeInTheDocument();
      expect(title()).toBeNull();
      expect(screen.queryByText("notifications page")).toBeNull();
      expect(
        list().getByRole("button", { name: "Close settings" }),
      ).toBeVisible();
      expect(
        list().getByRole("button", { name: "Notifications" }),
      ).not.toHaveAttribute("aria-current");
    });

    it("gives the page picked the window, and its arrow goes Back to the list", async () => {
      const { rerender } = at("/settings");
      await userEvent.click(list().getByRole("button", { name: "Account" }));
      expect(window.location.pathname).toBe("/settings/account");
      rerender(<SettingsWindow area="personal" />);
      expect(theList()).toBeNull();
      expect(title()).toHaveTextContent("Account");
      expect(back()).toHaveFocus();

      const length = window.history.length;
      await userEvent.click(back());
      await waitFor(() => expect(window.location.pathname).toBe("/settings"));
      // Back, not a new entry: Forward opens the page again.
      expect(window.history.length).toBe(length);
      rerender(<SettingsWindow area="personal" />);
      expect(title()).toBeNull();
      expect(list().getByRole("button", { name: "Account" })).toHaveFocus();
    });

    it("has the recording under way at the foot of the list, and of a page", () => {
      state.recording = true;
      const recording = { name: "Recording" };
      const { unmount } = at("/settings");
      expect(list().getByRole("button", recording)).toBeVisible();
      unmount();
      at("/settings/account");
      expect(theList()).toBeNull();
      // Outside what scrolls, so no length of page takes it off the screen.
      expect(
        screen.getByRole("button", recording).closest("[data-scroll-gutter]"),
      ).toBeNull();
    });

    it("opens the page a link names, the arrow still leading to the list", async () => {
      const { rerender } = at("/settings/chapter/billing");
      expect(theList()).toBeNull();
      expect(title()).toHaveTextContent("Plan and billing");
      // The window has the focus, so the arrow opens without its word up.
      expect(screen.getByRole("dialog")).toHaveFocus();
      const length = window.history.length;
      await userEvent.click(back());
      expect(window.location.pathname).toBe("/settings/chapter");
      expect(window.history.length).toBe(length);
      rerender(<SettingsWindow area="personal" />);
      expect(
        list().getByRole("button", { name: "Plan and billing" }),
      ).toHaveFocus();
    });

    it("starts at the Chapter group from the chapter's door", () => {
      state.scrollWithin.mockReset();
      at("/settings/chapter");
      expect(state.scrollWithin).toHaveBeenCalledWith(
        list().getByRole("heading", {
          level: 2,
          name: "Chapter settings Northfield",
        }),
        expect.objectContaining({ block: "start" }),
      );
    });

    it("draws a search's matches in the list's place, and opens one", async () => {
      const { rerender } = at("/settings");
      const search = screen.getByPlaceholderText("Search settings");
      await userEvent.type(search, "quiet");
      expect(search).toHaveFocus();
      expect(title()).toHaveTextContent("2 results");
      expect(list().queryByRole("button", { name: "Account" })).toBeNull();
      await userEvent.click(
        screen.getByRole("button", { name: /Quiet hours/ }),
      );
      rerender(<SettingsWindow area="personal" />);
      expect(theList()).toBeNull();
      expect(screen.getByText("notifications page")).toBeInTheDocument();
    });

    /** The page's code is on its way, until what this returns is called. */
    const codeComing = (page: "roles" | "logs") => {
      const view = BUILT_PAGE_VIEWS[page]!;
      const { Draw } = view;
      view.Draw = PageLoading;
      return () => {
        view.Draw = Draw;
      };
    };

    it("draws no arrow to the list while a level is on its way, whose own is coming", () => {
      const role = "/settings/chapter/roles?view=role&item=r-1";
      const wayBack = () =>
        screen.queryByRole("button", { name: "Back to Settings" });
      // The access check is out.
      state.permissions = undefined;
      state.kept = ["*"];
      const { rerender } = at(role);
      expect(title()).toHaveTextContent("Roles and permissions");
      expect(wayBack()).toBeNull();
      // So is the page's code.
      state.permissions = ["*"];
      const arrive = codeComing("roles");
      rerender(<SettingsWindow area="personal" />);
      expect(wayBack()).toBeNull();
      arrive();
      rerender(<SettingsWindow area="personal" key="here" />);
      expect(
        screen.getByRole("button", { name: "Roles and permissions" }),
      ).toBeVisible();
      expect(wayBack()).toBeNull();
    });

    it("keeps the arrow to the list over a page on its way, and a level that came without one", () => {
      const arrive = codeComing("logs");
      const { unmount } = at("/settings/chapter/logs");
      expect(back()).toBeVisible();
      arrive();
      unmount();
      at("/settings/chapter/billing?view=plan");
      expect(back()).toBeVisible();
    });

    it("keeps a way back and out of a page the viewer has nothing on", () => {
      state.permissions = MEMBER;
      at("/settings/chapter/billing");
      expect(title()).toHaveTextContent("Plan and billing");
      expect(back()).toBeVisible();
      expect(
        screen.getByRole("button", { name: "Close settings" }),
      ).toBeVisible();
    });

    it("says a failed grants read under the pages it could list", async () => {
      state.permissions = undefined;
      state.failed = new TypeError("Failed to fetch");
      at("/settings");
      expect(
        list().getByRole("button", { name: "Notifications" }),
      ).toBeVisible();
      await userEvent.click(list().getByRole("button", { name: "Try again" }));
      expect(state.retry).toHaveBeenCalledTimes(1);
    });
  });

  it("starts the opened page's reads and its group's first few as it opens", () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="chapter" slug="logs" />);
    expect(state.warm).toHaveBeenCalledTimes(1);
    expect(state.warm).toHaveBeenCalledWith([
      "logs",
      "chapter-profile",
      "semester",
      "billing",
    ]);
  });

  it("starts a row's reads when the pointer rests on it or focus lands on it", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    state.warm.mockReset();
    await userEvent.hover(list().getByRole("button", { name: "Logs" }));
    expect(state.warm).not.toHaveBeenCalled();
    // Logs is in the other group, so its first pages start with it (#7931).
    await waitFor(() =>
      expect(state.warm).toHaveBeenLastCalledWith([
        "logs",
        "chapter-profile",
        "semester",
        "billing",
      ]),
    );
    list().getByRole("button", { name: "Account" }).focus();
    expect(state.warm).toHaveBeenLastCalledWith(["account"]);
  });

  // #7931: left to the effect after the move commits, the other group's
  // pages started a frame late, on either side of the page's content.
  it("starts the other group's first pages with a row of it, not after the move", () => {
    state.permissions = ["*"];
    window.history.replaceState(null, "", "/settings/account");
    render(<SettingsWindow area="personal" slug="account" />);
    state.warm.mockReset();
    list().getByRole("button", { name: "Members and invites" }).focus();
    expect(state.warm).toHaveBeenCalledTimes(1);
    expect(state.warm).toHaveBeenCalledWith([
      "members",
      "chapter-profile",
      "semester",
      "billing",
    ]);
  });

  it("starts nothing for a row the pointer only passes over", async () => {
    state.permissions = ["*"];
    render(<SettingsWindow area="personal" />);
    state.warm.mockReset();
    const row = list().getByRole("button", { name: "Logs" });
    fireEvent.pointerEnter(row);
    fireEvent.pointerLeave(row);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(state.warm).not.toHaveBeenCalled();
  });

  // A move inside the window keeps it mounted (#7605): what a fresh route
  // used to reset, the window resets itself.
  it("stays at the row a notice named, over the window's own return to the top (#8526)", () => {
    state.permissions = ["*"];
    window.history.replaceState(
      null,
      "",
      "/settings/chapter/recruitment?setting=card-channel",
    );
    const moves: string[] = [];
    vi.spyOn(Element.prototype, "scrollTop", "set").mockImplementation(
      () => void moves.push("top"),
    );
    state.scrollWithin.mockImplementation(() => void moves.push("row"));
    render(<SettingsWindow area="chapter" slug="recruitment" />);
    expect(moves).toContain("top");
    expect(moves.at(-1)).toBe("row");
    vi.restoreAllMocks();
    expect(window.location.search).toBe("");
  });

  it("opens the page over a tool and a search left open when a notice names its row (#8526)", async () => {
    state.permissions = ["*"];
    const path = "/settings/chapter/recruitment";
    window.history.replaceState(null, "", path);
    const { rerender } = render(
      <SettingsWindow area="chapter" slug="recruitment" />,
    );
    await userEvent.click(
      screen.getByRole("button", { name: "recruitment page" }),
    );
    await userEvent.type(
      screen.getByPlaceholderText("Search settings"),
      "logs",
    );
    state.scrollWithin.mockReset();
    window.history.replaceState(null, "", `${path}?setting=card-channel`);
    rerender(<SettingsWindow area="chapter" slug="recruitment" />);
    expect(screen.getByText("recruitment page")).toBeInTheDocument();
    expect(state.scrollWithin).toHaveBeenCalledTimes(1);
  });

  describe("over the page it was opened on", () => {
    const over = async () => {
      const user = userEvent.setup();
      inShell({
        at: "/documents?folder=Bylaws",
        draw: ({ address }) =>
          address.startsWith("/settings") ? (
            <SettingsWindow area="personal" />
          ) : (
            <Link href="/settings/chat">Settings over {address}</Link>
          ),
      });
      await user.click(screen.getByRole("link"));
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      // Another page of it, so closing leaves more than one step behind.
      await user.click(list().getByRole("button", { name: "Notifications" }));
      return user;
    };
    const closed = async () => {
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(window.location.pathname + window.location.search).toBe(
        "/documents?folder=Bylaws",
      );
      expect(screen.getByRole("link")).toBeInTheDocument();
    };

    it("closes to that page by its X", async () => {
      const user = await over();
      await user.click(screen.getByRole("button", { name: "Close settings" }));
      await closed();
    });

    it("goes to the meeting being recorded, from its row in the list", async () => {
      state.recording = true;
      const user = await over();
      await user.click(screen.getByRole("button", { name: "Recording" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
      expect(window.location.search).toBe("?event=e1");
    });

    it("closes to that page by Escape", async () => {
      const user = await over();
      await user.keyboard("{Escape}");
      await closed();
    });

    it("takes the cursor from a field typed in by Escape, and closes by the next", async () => {
      const user = await over();
      const field = screen.getByLabelText("A plain field");
      await user.type(field, "field");
      await user.keyboard("{Escape}");
      expect(screen.getByRole("dialog")).toHaveFocus();
      expect(field).toHaveValue("Westfield");
      await user.keyboard("{Escape}");
      await closed();
    });

    it("puts a field that saves back by Escape, and closes by the next", async () => {
      const user = await over();
      const days = screen.getByRole("textbox", { name: "Days" });
      await user.type(days, "5");
      await user.keyboard("{Escape}");
      expect(days).toHaveValue("7");
      expect(days).toHaveFocus();
      await user.keyboard("{Escape}");
      await closed();
      expect(state.save).not.toHaveBeenCalled();
    });

    it("saves a field left by Back with the cursor in it", async () => {
      const user = await over();
      await user.click(list().getByRole("button", { name: "Chat" }));
      await user.click(list().getByRole("button", { name: "Notifications" }));
      await user.type(screen.getByRole("textbox", { name: "Days" }), "5");
      await goBack();
      expect(state.save).toHaveBeenCalledWith("75", "7");
    });

    it("gives the focus back to the button of the list it was opened from", async () => {
      // The list closes as the window takes the focus from it.
      const you = (
        <Popover label="You" trigger={<button type="button">You</button>}>
          <Link href="/settings/chat">Settings</Link>
        </Popover>
      );
      inShell({
        at: "/documents",
        draw: ({ address }) =>
          address.startsWith("/settings") ? (
            <SettingsWindow area="personal" />
          ) : (
            you
          ),
      });
      screen.getByRole("button", { name: "You" }).focus();
      await userEvent.keyboard("{Enter}");
      (await screen.findByRole("link", { name: "Settings" })).focus();
      await userEvent.keyboard("{Enter}");
      const window = await screen.findByRole("dialog", { name: "Settings" });
      await waitFor(() => expect(window).toContainElement(focused()));
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "You" })).toHaveFocus(),
      );
    });

    it("gives the focus back to what opened it", async () => {
      const user = await over();
      expect(screen.getByRole("dialog")).toContainElement(
        document.activeElement as HTMLElement,
      );
      await user.keyboard("{Escape}");
      await closed();
      await waitFor(() => expect(screen.getByRole("link")).toHaveFocus());
    });
  });

  describe("what a line of Logs opens", () => {
    const openLogs = async (form: "wide" | "rail" = "wide") => {
      state.permissions = ["*"];
      inShell({
        at: "/documents",
        form,
        draw: ({ address }) =>
          address.startsWith("/settings") ? (
            <SettingsWindow area="chapter" />
          ) : (
            <Link href="/settings/chapter">Settings</Link>
          ),
      });
      await userEvent.click(screen.getByRole("link"));
      await userEvent.click(list().getByRole("button", { name: "Logs" }));
    };
    const line = (name: string) =>
      userEvent.click(screen.getAllByRole("link", { name })[0]!);
    const arrows = () =>
      screen
        .queryAllByRole("button", { name: /^(Back to|Logs$|Roles and)/ })
        .filter((button) => button.closest("nav") === null)
        .map(
          (button) => button.getAttribute("aria-label") ?? button.textContent,
        );
    const column = () =>
      screen.getByRole("heading", { level: 1 }).closest("section")!;

    // jsdom lays nothing out, and a box of no height is a hidden one.
    beforeEach(() => {
      const shows = vi
        .spyOn(HTMLElement.prototype, "clientHeight", "get")
        .mockReturnValue(600);
      return () => shows.mockRestore();
    });
    const scroll = (top: number) => {
      column().scrollTop = top;
      fireEvent.scroll(column());
    };

    it("opens each page at its top, and goes back to where the last one was left (#8955)", async () => {
      await openLogs();
      scroll(250);
      await line("A line about a role");
      expect(column().scrollTop).toBe(0);
      scroll(90);
      await userEvent.click(screen.getByRole("button", { name: "Its tier" }));
      expect(column().scrollTop).toBe(0);
      scroll(40);
      await goBack();
      expect(screen.getByRole("heading", { name: "role r-1" })).toBeVisible();
      expect(column().scrollTop).toBe(90);
      expect(screen.getByRole("button", { name: "Its tier" })).toHaveFocus();
      await goBack();
      expect(column().scrollTop).toBe(250);
      expect(
        screen.getByRole("link", { name: "A line about a role" }),
      ).toHaveFocus();
      // Opened again, it is a new visit.
      await line("A line about a role");
      expect(column().scrollTop).toBe(0);
      // So is a page the list opens, the open one too.
      const logs = list().getByRole("button", { name: "Logs" });
      await userEvent.click(logs);
      expect(column().scrollTop).toBe(0);
      scroll(120);
      await userEvent.click(logs);
      expect(column().scrollTop).toBe(0);
      // And one Search finds, the open one too.
      scroll(120);
      await userEvent.type(
        screen.getByPlaceholderText("Search settings"),
        "logs",
      );
      await userEvent.click(
        within(column()).getAllByRole("button", { name: /^Logs/ })[0]!,
      );
      expect(screen.getByText("logs page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(0);
    });

    it("keeps its place when the list or Search opens another page", async () => {
      await openLogs();
      scroll(250);
      await userEvent.click(
        list().getByRole("button", { name: "Plan and billing" }),
      );
      expect(column().scrollTop).toBe(0);
      await goBack();
      expect(column().scrollTop).toBe(250);
      await userEvent.type(
        screen.getByPlaceholderText("Search settings"),
        "billing",
      );
      await userEvent.click(
        within(column()).getAllByRole("button", {
          name: /^Plan and billing/,
        })[0]!,
      );
      expect(screen.getByText("billing page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(0);
      await goBack();
      expect(column().scrollTop).toBe(250);
    });

    it("is where every way out of a deleted one goes, by its name", async () => {
      await openLogs();
      await line("A line about a role");
      await userEvent.click(screen.getByRole("button", { name: "Delete it" }));
      expect(await screen.findByText("logs page")).toBeInTheDocument();
      // Forward comes to what is gone: its arrow, and the button under the line.
      await goForward();
      expect(screen.getByText(/This role was deleted/)).toBeInTheDocument();
      expect(arrows()).toEqual(["Logs", "Logs"]);
      await userEvent.click(
        within(column()).getAllByRole("button", { name: "Logs" })[1]!,
      );
      expect(await screen.findByText("logs page")).toBeInTheDocument();
    });

    it("is where it was once a search over it is cleared", async () => {
      await openLogs();
      scroll(250);
      const search = screen.getByPlaceholderText("Search settings");
      await userEvent.type(search, "quiet");
      scroll(30);
      await userEvent.clear(search);
      expect(screen.getByText("logs page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(250);
    });

    it("has one arrow back to Logs, which finds it where it was left", async () => {
      await openLogs();
      expect(arrows()).toEqual([]);
      scroll(420);

      await line("A line about billing");
      expect(screen.getByText("billing page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(0);
      expect(arrows()).toEqual(["Back to Logs"]);
      await userEvent.click(
        screen.getByRole("button", { name: "Back to Logs" }),
      );
      expect(await screen.findByText("logs page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(420);
      expect(arrows()).toEqual([]);

      await line("A line about a role");
      expect(screen.getByRole("heading", { name: "role r-1" })).toBeVisible();
      expect(arrows()).toEqual(["Logs"]);
      // What the role opens goes up to where that was opened from, not Logs.
      await userEvent.click(screen.getByRole("button", { name: "Its tier" }));
      expect(arrows()).toEqual(["Roles and permissions"]);
      await goBack();
      await userEvent.click(
        within(column()).getByRole("button", { name: "Logs" }),
      );
      expect(await screen.findByText("logs page")).toBeInTheDocument();
      expect(column().scrollTop).toBe(420);
    });

    it("keeps the arrow when another page was opened since and left by Back", async () => {
      await openLogs();
      await line("A line about a role");
      await userEvent.click(list().getByRole("button", { name: "Calendar" }));
      expect(arrows()).toEqual([]);
      await goBack();
      expect(await screen.findByText("role r-1")).toBeInTheDocument();
      expect(arrows()).toEqual(["Logs"]);
      await userEvent.click(
        within(column()).getByRole("button", { name: "Logs" }),
      );
      expect(await screen.findByText("logs page")).toBeInTheDocument();
    });

    it("has none once the page is picked from the list", async () => {
      await openLogs();
      await line("A line about billing");
      await goBack();
      await userEvent.click(
        list().getByRole("button", { name: "Plan and billing" }),
      );
      expect(screen.getByText("billing page")).toBeInTheDocument();
      expect(arrows()).toEqual([]);
    });

    it("goes back to Logs, not to the list, in a phone's window", async () => {
      await openLogs("rail");
      expect(arrows()).toEqual(["Back to Settings"]);
      await line("A line about billing");
      await userEvent.click(
        screen.getByRole("button", { name: "Back to Logs" }),
      );
      expect(await screen.findByText("logs page")).toBeInTheDocument();
      expect(arrows()).toEqual(["Back to Settings"]);
    });

    it("has one arrow, up one level, in a phone's window", async () => {
      await openLogs("rail");
      await line("A line about a role");
      expect(arrows()).toEqual(["Logs"]);
      await userEvent.click(screen.getByRole("button", { name: "Its tier" }));
      expect(arrows()).toEqual(["Roles and permissions"]);
      await goBack();
      await userEvent.click(screen.getByRole("button", { name: "Logs" }));
      expect(await screen.findByText("logs page")).toBeInTheDocument();
      expect(arrows()).toEqual(["Back to Settings"]);
    });

    it("gives the focus to what opened it after a place was opened out of it", async () => {
      state.permissions = ["*"];
      inShell({
        at: "/documents",
        sidebar: (go) => (
          <button onClick={() => go("/settings/chapter/logs")}>You</button>
        ),
        draw: ({ address }) =>
          address.startsWith("/settings") ? (
            <SettingsWindow area="chapter" />
          ) : (
            <Pane key={address}>{address}</Pane>
          ),
      });
      screen.getByRole("button", { name: "You" }).focus();
      await userEvent.keyboard("{Enter}");
      (
        await screen.findByRole("link", { name: "A line about a place" })
      ).focus();
      await userEvent.keyboard("{Enter}");
      expect(await screen.findByText("/rush")).toBeVisible();
      await goBack();
      await waitFor(() =>
        expect(
          screen.getByRole("link", { name: "A line about a place" }),
        ).toHaveFocus(),
      );
      await userEvent.keyboard("{Escape}");
      await waitFor(() =>
        expect(screen.getByRole("button", { name: "You" })).toHaveFocus(),
      );
    });

    describe("a member's card, over the window", () => {
      beforeAll(async () => {
        await boxCode("person")();
      });
      const card = () => screen.findByRole("dialog", { name: "Cole Hartman" });
      const pressIn = async (name: string) =>
        userEvent.click(within(await card()).getByRole("button", { name }));
      const noCard = () =>
        waitFor(() =>
          expect(
            screen.queryByRole("dialog", { name: "Cole Hartman" }),
          ).toBeNull(),
        );

      it("takes its own presses, and leaves Settings as it is", async () => {
        await openLogs();
        await line("A line about a member");
        await pressIn("Copy email");
        expect(await card()).toBeInTheDocument();
        await pressIn("Close card");
        await noCard();
        await line("A line about a member");
        await card();
        await userEvent.keyboard("{Escape}");
        await noCard();
        expect(window.location.pathname).toBe("/settings/chapter/logs");
        expect(screen.getByText("logs page")).toBeInTheDocument();
      });

      it("opens what is pressed in it over the page, with a way back to Settings", async () => {
        await openLogs();
        await line("A line about a member");
        await pressIn("Message");
        await waitFor(() =>
          expect(window.location.search).toBe("?channel=dm-1"),
        );
        expect(screen.queryByText("logs page")).toBeNull();
        await goBack();
        expect(await screen.findByText("logs page")).toBeInTheDocument();
      });

      it("finds Settings as it was left, on the line that was pressed", async () => {
        await openLogs();
        const scroller = () =>
          document.querySelector<HTMLElement>("[data-settings-list-scroll]")!;
        scroller().scrollTop = 70;
        fireEvent.scroll(scroller());
        scroll(540);
        // The second of two that say the same.
        const same = () =>
          screen.getAllByRole("link", { name: "A line about a member" })[1]!;
        await userEvent.click(same());
        await pressIn("Message");
        await waitFor(() =>
          expect(window.location.search).toBe("?channel=dm-1"),
        );
        await goBack();
        expect(await screen.findByText("logs page")).toBeInTheDocument();
        expect(column().scrollTop).toBe(540);
        expect(scroller().scrollTop).toBe(70);
        await waitFor(() => expect(same()).toHaveFocus());
        // Left, the focus goes to what opened it; opened again, it starts over.
        await userEvent.keyboard("{Escape}");
        const opener = await screen.findByRole("link", { name: "Settings" });
        await waitFor(() => expect(opener).toHaveFocus());
        await userEvent.click(opener);
        await userEvent.click(list().getByRole("button", { name: "Logs" }));
        expect(column().scrollTop).toBe(0);
        expect(scroller().scrollTop).toBe(0);
      });

      it("still closes Settings on a press on the dim around it", async () => {
        await openLogs();
        const dim = screen
          .getByRole("dialog", { name: "Settings" })
          .parentElement!.querySelector<HTMLElement>('[class*="bg-scrim"]')!;
        await userEvent.click(dim);
        await waitFor(() =>
          expect(window.location.pathname).toBe("/documents"),
        );
      });
    });
  });

  it("says its version at the foot of the list, and Beta only to a member on it (#7339)", () => {
    vi.stubEnv("NEXT_PUBLIC_FRAPP_VERSION", "0.52.0");
    state.ring = "stable";
    const { rerender } = render(<SettingsWindow area="personal" />);
    expect(list().getByText("Frapp 0.52.0")).toBeInTheDocument();
    expect(list().queryByText("Beta")).toBeNull();
    state.ring = "beta";
    rerender(<SettingsWindow area="personal" />);
    expect(list().getByText("Beta")).toBeInTheDocument();
  });

  it("leaves the line out of a build with no version (#7339)", () => {
    vi.stubEnv("NEXT_PUBLIC_FRAPP_VERSION", "");
    state.ring = "stable";
    const { rerender } = render(<SettingsWindow area="personal" />);
    expect(list().queryByText(/^Frapp( \d|$)/)).toBeNull();
    // A member on beta still sees that they are.
    state.ring = "beta";
    rerender(<SettingsWindow area="personal" />);
    expect(list().getByText("Frapp")).toBeInTheDocument();
    expect(list().getByText("Beta")).toBeInTheDocument();
  });
});
