import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi, afterEach } from "vitest";
import { idleMutation, loadedEmpty } from "@/tests/settings-harness";

// `@repo/validation`'s beta list, emptied so this spec pins the ordinary
// module rule with dues as its example. A test that wants dues beta-off, as
// it is for the beta, sets `betaOff.keys`.
const betaOff = vi.hoisted(() => ({ keys: [] as string[] }));
vi.mock("@repo/validation/beta-off-modules", () => ({
  get BETA_OFF_MODULES() {
    return betaOff.keys;
  },
  isBetaOffModule: (key: string) => betaOff.keys.includes(key),
}));
afterEach(() => {
  betaOff.keys = [];
});

/**
 * The Settings page shows each viewer what they can use (#2946).
 *
 * Settings became the one door to officer setup and tools when the nav's
 * Admin group folded into it, so the Chapter settings link now admits a treasurer
 * who holds only `reports:export`. Before, every setup tab rendered for
 * whoever arrived, and the config-gated ones answered a non-holder with
 * "Couldn't load chapter configuration". `settings-access.spec.ts` pins the
 * rules; this pins that the page renders by them.
 */

afterEach(() => {
  ai.available = false;
});

const { permissions, search, currentChapter, ai } = vi.hoisted(() => ({
  // Whether the server has AI (`aiAvailableFrom(useAiConsent())`).
  ai: { available: false },
  permissions: {
    current: undefined as string[] | undefined,
    failed: false,
    offline: false,
    refetch: vi.fn(),
  },
  search: { current: "" },
  currentChapter: {
    current: {
      name: "Alpha Beta Gamma",
      university: "State",
      subscription_status: "active",
      enabled_modules: {} as Record<string, boolean>,
    },
  },
}));

vi.mock("@repo/hooks", async () =>
  (await import("@/tests/settings-harness")).settingsHooks({
    currentChapter: () => ({
      data: currentChapter.current,
      isPending: false,
      isLoading: false,
      isError: false,
      fetchStatus: "idle",
      refetch: vi.fn(),
    }),
    overrides: {
      aiAvailableFrom: () => ai.available,
      // A read that can still be in flight, or fail.
      useMyPermissions: () => ({
        data: permissions.current
          ? { permissions: permissions.current }
          : undefined,
        isPending: !permissions.current && !permissions.failed,
        isError: permissions.failed,
        error: permissions.failed ? new Error("Network down") : null,
        fetchStatus: "idle",
        refetch: permissions.refetch,
      }),
      useRoleTiers: loadedEmpty,
      useMembers: loadedEmpty,
      useViewerUserId: () => null,
      useUpdateRole: idleMutation,
      useUpdateRoleTier: idleMutation,
      useMeetingTemplate: () => ({
        data: { sections: ["attendance", "notes"] },
        isPending: false,
        isError: false,
      }),
      useSetMeetingTemplate: idleMutation,
    },
  }),
);

vi.mock("@/lib/providers/network-provider", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/providers/network-provider")>();
  return {
    ...actual,
    useNetwork: () => ({
      ...actual.useNetwork(),
      isOffline: permissions.offline,
      probeOnce: vi.fn(),
    }),
  };
});

vi.mock("@/lib/stores/chapter-store", async () =>
  (await import("@/tests/settings-harness")).chapterStore(),
);

vi.mock("next/navigation", async () =>
  (await import("@/tests/settings-harness")).navigation(
    () => new URLSearchParams(search.current),
  ),
);

vi.mock("@/components/shared/can", async () =>
  (await import("@/tests/settings-harness")).canPassThrough(),
);

vi.mock("@/lib/hooks/use-toast", async () =>
  (await import("@/tests/settings-harness")).toastStub(),
);

// The Roles tab's matrix has its own reads and its own spec; here it only has
// to be the tab a deep link lands on.
// The officer tools have their own specs; here they only have to be where
// the page puts them (#3837).
vi.mock("@/components/settings/settings-tool-views", () => ({
  SettingsToolPage: (props: { toolId: string }) => (
    <p>{`${props.toolId} body`}</p>
  ),
  SettingsToolSubpage: (props: {
    subpage: { kind: string; channelId?: string };
  }) => (
    <p>{`subpage: ${props.subpage.kind} ${props.subpage.channelId ?? ""}`}</p>
  ),
}));
vi.mock("@/components/billing/plan-and-billing", () => ({
  PlanAndBilling: ({ page }: { page?: string | null }) => (
    <div data-testid="plan-and-billing" data-page={page ?? ""} />
  ),
}));
vi.mock("@/components/settings/settings-roles-tab", () => ({
  SettingsRolesTab: () => <p>Roles matrix</p>,
}));

// The pledge class tab has its own spec; here it shows what the page hands it.
vi.mock("@/components/settings/settings-classes-tab", () => ({
  SettingsClassesTab: (props: {
    canManage: boolean;
    classTerm: string;
    orderTerm: string;
  }) => (
    <p>
      {`classes tab: ${props.canManage ? "can manage" : "read only"}, ${props.classTerm}, ${props.orderTerm}`}
    </p>
  ),
}));

const { SettingsPage } = await import("./settings-page");

function tabNames() {
  return screen.queryAllByRole("tab").map((tab) => tab.textContent);
}

/** The tool links on the open module page (#4073), label and href. */
function tools() {
  const section = screen.queryByRole("list", { name: "Tools" });
  return section
    ? within(section as HTMLElement)
        .getAllByRole("link")
        .map((link) => [
          (link.querySelector("span span") ?? link).textContent,
          link.getAttribute("href"),
        ])
    : [];
}

const MODULE_ROWS = [
  "Chat",
  "Announcements",
  "Events",
  "Points",
  "Service hours",
  "Study zones",
  "Tasks",
  "Polls",
  "Meetings",
  "Documents",
  "Backwork",
  "Reports",
  "Recruitment",
  "Dues",
];

describe("Settings shows each viewer what they can use", () => {
  beforeEach(() => {
    permissions.current = undefined;
    permissions.failed = false;
    permissions.offline = false;
    permissions.refetch.mockClear();
    search.current = "";
    currentChapter.current = {
      ...currentChapter.current,
      enabled_modules: {},
      // A test that gives the chapter its own words must not leak them.
      vocabulary: undefined,
    } as typeof currentChapter.current;
  });

  it("gives the President every setup row and a page for every module (#4073)", () => {
    permissions.current = ["*"];
    render(<SettingsPage />);
    expect(tabNames()).toEqual([
      "Chapter",
      "Semester",
      "Privacy",
      "Plan and billing",
      "Logs",
      "Roles",
      "Pledge class",
      "Member fields",
      ...MODULE_ROWS,
    ]);
    // No Tools group in the rail: each tool is on its module's page.
    expect(
      screen.queryByRole("navigation", { name: "Officer tools" }),
    ).toBeNull();
  });

  it("adds the AI row under Chapter only while the server has AI (#4308)", () => {
    permissions.current = ["*"];
    ai.available = true;
    render(<SettingsPage />);
    expect(tabNames().slice(0, 5)).toEqual([
      "Chapter",
      "Semester",
      "Privacy",
      "AI",
      "Plan and billing",
    ]);
  });

  it("lists Chat admin and Discord import as rows on the Chat page (#3837, #6030)", () => {
    permissions.current = ["*"];
    search.current = "tab=chat";
    render(<SettingsPage />);
    expect(screen.queryByText("chat-admin body")).toBeNull();
    expect(tools()).toEqual([
      ["Chat admin", "/settings?tab=chat&page=chat-admin"],
      ["Discord import", "/settings?tab=chat&tool=discord-import"],
    ]);
    // The import's row says its state at its end (#6031).
    expect(
      screen.getByRole("link", { name: /^discord import/i }),
    ).toHaveTextContent("Not started");
  });

  it("opens a tool's page from a search link made before the pages existed", () => {
    // A shipped phone build's search opens web results with no `page`.
    permissions.current = ["*"];
    search.current = "tab=geofences&setting=study-zones";
    render(<SettingsPage />);
    expect(screen.getByText("study-zones body")).toBeInTheDocument();
  });

  it("opens Chat admin in place of the Chat page, with a way back", () => {
    permissions.current = ["*"];
    search.current = "tab=chat&page=chat-admin";
    render(<SettingsPage />);
    expect(screen.getByText("chat-admin body")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Chat" })).toHaveAttribute(
      "href",
      "/settings?tab=chat",
    );
  });

  it("opens a channel's settings and Discord import in place of the Chat page", () => {
    permissions.current = ["*"];
    search.current = "tab=chat&channel=c-1";
    const { unmount } = render(<SettingsPage />);
    expect(screen.getByText("subpage: channel c-1")).toBeInTheDocument();
    expect(screen.queryByText("chat-admin body")).toBeNull();
    // The rail stays, with Chat lit.
    expect(screen.getByRole("tab", { name: "Chat" })).toHaveAttribute(
      "data-state",
      "active",
    );
    unmount();

    search.current = "tab=chat&tool=discord-import";
    render(<SettingsPage />);
    expect(screen.getByText(/subpage: discord-import/)).toBeInTheDocument();
  });

  it("leaves a viewer without the tool on the Chat page itself", () => {
    permissions.current = ["chapter-config:view", "members:view"];
    search.current = "tab=chat&channel=c-1";
    render(<SettingsPage />);
    expect(screen.queryByText(/subpage:/)).toBeNull();
    expect(screen.queryByText("chat-admin body")).toBeNull();
  });

  it("drops a page opened inside a row when the officer moves to another row", () => {
    permissions.current = ["*"];
    search.current = "tab=chat&channel=c-1";
    window.history.replaceState(null, "", "/settings?tab=chat&channel=c-1");
    render(<SettingsPage />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Reports" }));
    expect(window.location.search).toBe("?tab=reports");
  });

  it("drops the Dues page while dues is beta-off", () => {
    permissions.current = ["*"];
    betaOff.keys = ["dues"];
    render(<SettingsPage />);
    expect(tabNames()).not.toContain("Dues");
    expect(tabNames()).not.toContain("DuesOff");
  });

  it("marks a module the chapter switched off in the rail, and keeps its page", () => {
    permissions.current = ["*"];
    currentChapter.current = {
      ...currentChapter.current,
      enabled_modules: { events: false },
    };
    render(<SettingsPage />);
    expect(tabNames()).toContain("EventsOff");
  });

  it("gives a tools-only viewer the page their tool lives on, and nothing that would fail", () => {
    permissions.current = ["members:view", "reports:export"];
    search.current = "tab=reports";
    render(<SettingsPage />);
    expect(tabNames()).toEqual(["Reports"]);
    expect(
      screen.queryByText(/couldn't load chapter configuration/i),
    ).toBeNull();
    // The export form is a row on the page that opens it (#6030).
    expect(tools()).toEqual([
      ["Export a report", "/settings?tab=reports&page=reports"],
    ]);
    expect(screen.queryByText("reports body")).toBeNull();
  });

  it("gives a treasurer Plan and billing beside their tool's page (#3827)", () => {
    permissions.current = ["members:view", "billing:view", "reports:export"];
    render(<SettingsPage />);
    expect(tabNames()).toEqual(["Plan and billing", "Reports"]);
    expect(
      screen.queryByText(/couldn't load chapter configuration/i),
    ).toBeNull();
  });

  it("opens Plan and billing's own page, and its lit row goes back (#6031)", () => {
    permissions.current = ["*"];
    search.current = "tab=billing&page=plan";
    window.history.replaceState(null, "", "/settings?tab=billing&page=plan");
    render(<SettingsPage />);

    expect(screen.getByTestId("plan-and-billing")).toHaveAttribute(
      "data-page",
      "plan",
    );
    // Its `page` is not taken for a Chapter tab page.
    expect(window.location.search).toBe("?tab=billing&page=plan");
    expect(
      screen.getByRole("tab", { name: "Plan and billing" }),
    ).toHaveAttribute("data-state", "active");

    fireEvent.click(screen.getByRole("tab", { name: "Plan and billing" }));
    expect(window.location.search).toBe("?tab=billing");
  });

  it("leaves a Chapter page name on another row to that row", () => {
    permissions.current = ["*"];
    search.current = "tab=billing&page=identity";
    window.history.replaceState(
      null,
      "",
      "/settings?tab=billing&page=identity",
    );
    render(<SettingsPage />);
    expect(
      screen.getByRole("tab", { name: "Plan and billing" }),
    ).toHaveAttribute("data-state", "active");
    expect(window.location.search).toBe("?tab=billing&page=identity");
  });

  it("opens Plan and billing from an old Danger zone link", () => {
    permissions.current = ["*"];
    search.current = "tab=danger";
    render(<SettingsPage />);
    expect(
      screen.getByRole("tab", { name: "Plan and billing" }),
    ).toHaveAttribute("data-state", "active");
  });

  it("opens Roles from an old Groups link", () => {
    permissions.current = ["*"];
    search.current = "tab=groups";
    render(<SettingsPage />);
    expect(screen.getByRole("tab", { name: "Roles" })).toHaveAttribute(
      "data-state",
      "active",
    );
  });

  it("tells a viewer with nothing here who can change that", () => {
    permissions.current = ["members:view"];
    render(<SettingsPage />);
    expect(
      screen.getByText(/nothing in chapter settings for your role/i),
    ).toBeInTheDocument();
  });

  it("lands a deep link to a tab the viewer lacks on the first tab they have", () => {
    // `members:order` comes with `roles:manage` (#6529's migration).
    permissions.current = ["roles:manage", "members:order"];
    search.current = "tab=events";
    render(<SettingsPage />);
    expect(tabNames()).toEqual(["Roles", "Pledge class"]);
    expect(screen.getByRole("tab", { name: "Roles" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("names the pledge class tab in the chapter's own word", () => {
    permissions.current = ["roles:manage", "members:order"];
    currentChapter.current = {
      ...currentChapter.current,
      vocabulary: { class: "Line" },
    } as typeof currentChapter.current;
    render(<SettingsPage />);
    expect(tabNames()).toEqual(["Roles", "Line"]);
  });

  it("opens the pledge class tab writable for a members:order holder, in the chapter's words", () => {
    permissions.current = ["roles:manage", "members:order"];
    search.current = "tab=classes";
    render(<SettingsPage />);
    expect(
      screen.getByText(
        "classes tab: can manage, Pledge class, Fraternal order",
      ),
    ).toBeInTheDocument();
  });

  it("hides a tool whose module the chapter switched off", () => {
    permissions.current = ["*"];
    search.current = "tab=reports";
    currentChapter.current = {
      ...currentChapter.current,
      enabled_modules: { reports: false },
    };
    render(<SettingsPage />);
    expect(tools()).toEqual([]);
    expect(screen.queryByText("reports body")).toBeNull();
    expect(
      screen.getByText(/^Off\. The Reports tool is hidden/),
    ).toBeInTheDocument();
  });

  it("offers Meetings' sections while Meetings is on", () => {
    permissions.current = ["*"];
    search.current = "tab=meetings";
    render(<SettingsPage />);
    expect(
      screen.getByRole("link", { name: /sections in the minutes/i }),
    ).toBeInTheDocument();
  });

  // `PUT /v1/meetings/template` carries `@RequireModule('meetings')`, so a
  // switch drawn while the module is off could only fail (#5634).
  it("offers no Meetings sections, and no switches, while Meetings is off", () => {
    permissions.current = ["*"];
    search.current = "tab=meetings&page=sections";
    currentChapter.current = {
      ...currentChapter.current,
      enabled_modules: { meetings: false },
    };
    render(<SettingsPage />);
    expect(
      screen.queryByRole("link", { name: /sections in the minutes/i }),
    ).toBeNull();
    expect(screen.queryByText("Sections in the minutes")).toBeNull();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
  });

  // The template routes take `members:view` too (`MeetingController`).
  it("offers no Meetings sections to a config editor without members:view", () => {
    permissions.current = ["chapter-config:view", "chapter-config:manage"];
    search.current = "tab=meetings&page=sections";
    render(<SettingsPage />);
    expect(
      screen.queryByRole("link", { name: /sections in the minutes/i }),
    ).toBeNull();
    expect(screen.queryByText("Sections in the minutes")).toBeNull();
  });

  it("drops a tools-only viewer's page when its tool's module is off", () => {
    permissions.current = ["members:view", "reports:export"];
    currentChapter.current = {
      ...currentChapter.current,
      enabled_modules: { reports: false },
    };
    render(<SettingsPage />);
    expect(tabNames()).toEqual([]);
  });

  it("draws no tab or tool until permissions answer (#3854)", () => {
    // A member who reaches /settings by URL, or by the nav's old early click,
    // used to see an officer's whole rail before it was taken back.
    render(<SettingsPage />);
    expect(tabNames()).toEqual([]);
    expect(tools()).toEqual([]);
    expect(screen.getByText("Loading chapter settings")).toBeInTheDocument();
    expect(
      screen.queryByText(/Nothing in Chapter settings/),
    ).not.toBeInTheDocument();
  });

  it("says it is offline, and retries the permission read, when only that read is missing (#3854)", () => {
    // The chapter read is cached; the permission read never answered.
    permissions.offline = true;
    render(<SettingsPage />);
    expect(tabNames()).toEqual([]);
    expect(
      screen.getByText("Chapter settings unavailable offline"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry now" }));
    expect(permissions.refetch).toHaveBeenCalled();
  });

  it("refuses to guess when the permission read fails", () => {
    permissions.failed = true;
    render(<SettingsPage />);
    expect(tabNames()).toEqual([]);
    expect(
      screen.getByText("Couldn't load chapter settings"),
    ).toBeInTheDocument();
  });
});
