import { render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, beforeEach, vi, afterEach } from "vitest";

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
  aiRead.current = {
    data: null,
    isPending: false,
    fetchStatus: "idle",
    failureCount: 0,
  };
});

const { mockCurrentChapter } = vi.hoisted(() => ({
  mockCurrentChapter: vi.fn(),
}));

// A test sets the query here, or leaves it null to read the address bar,
// which the page itself moves (a rail row pushes `?tab=`, #6049).
let searchParams: URLSearchParams | null = new URLSearchParams();

// The AI read. By default a server with AI off: no AI row (#4308).
const aiRead = vi.hoisted(() => ({
  current: {
    data: null as object | null | undefined,
    isPending: false,
    fetchStatus: "idle" as "fetching" | "paused" | "idle",
    failureCount: 0,
  },
}));

vi.mock("@repo/hooks", async () =>
  (await import("@/tests/settings-harness")).settingsHooks({
    currentChapter: () => mockCurrentChapter(),
    permissions: () => ["chapter-config:view", "chapter-config:manage"],
    orgConfig: () => ({
      org_archetype: "ifc",
      enabled_modules: { events: false },
    }),
    overrides: {
      useAiConsent: () => aiRead.current,
      // The shared rule, whose own spec pins it in `@repo/hooks`.
      isFirstAiReadInFlight: (q: typeof aiRead.current) =>
        q.isPending && q.fetchStatus === "fetching" && q.failureCount === 0,
    },
  }),
);

// Mutable so a test can start with no active chapter, which is how zustand's
// `persist` cold-starts before it rehydrates.
let activeChapterId: string | null = "chap-1";

vi.mock("@/lib/stores/chapter-store", async () =>
  (await import("@/tests/settings-harness")).chapterStore(
    () => activeChapterId,
  ),
);

vi.mock("next/navigation", async () =>
  (await import("@/tests/settings-harness")).navigation(
    () => searchParams ?? new URLSearchParams(window.location.search),
  ),
);

vi.mock("@/components/shared/can", async () =>
  (await import("@/tests/settings-harness")).canPassThrough(),
);

vi.mock("@/lib/hooks/use-toast", async () =>
  (await import("@/tests/settings-harness")).toastStub(),
);

const { SettingsPage } = await import("./settings-page");

const eventsSwitch = () => screen.getByRole("switch", { name: /^events$/i });

/**
 * Links from before the module pages (#4073) say `?tab=modules&module=<key>`.
 * They open that module's page with its switch lit, through the same
 * `?setting=module-<key>` jump settings search and chat's ops-setup nudge use
 * (#5634), so there is one way to land on a switch. The jump's own spec
 * (`use-setting-jump.spec.tsx`) pins its one-shot.
 */
describe("settings ?module= deep link", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCurrentChapter.mockReturnValue({
      data: { id: "chap-1", name: "Test", subscription_status: "active" },
      isPending: false,
      isError: false,
    });
    searchParams = null;
    activeChapterId = "chap-1";
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("turns an old Modules link into the setting jump on its switch", async () => {
    window.history.replaceState(
      null,
      "",
      "/settings?tab=modules&module=events",
    );
    render(<SettingsPage />);

    await waitFor(() => expect(eventsSwitch()).toHaveFocus());
    expect(screen.getByRole("tab", { name: /^events/i })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    // Both one-shots spent: `?module=` at once, `?setting=` once it landed.
    await waitFor(() =>
      expect(`${window.location.pathname}${window.location.search}`).toBe(
        "/settings?tab=events",
      ),
    );
  });

  it("opens Events, unfocused, from an old Modules link without a module", () => {
    searchParams = new URLSearchParams("tab=modules");
    render(<SettingsPage />);

    expect(eventsSwitch()).toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  // A real catalog key with no page: Billing is Plan and billing, not a
  // module page, so nothing may be focused or opened for it.
  it("ignores a module key that has no page", () => {
    window.history.replaceState(
      null,
      "",
      "/settings?tab=events&module=billing",
    );
    render(<SettingsPage />);

    expect(document.body).toHaveFocus();
    expect(new URLSearchParams(window.location.search).has("setting")).toBe(
      false,
    );
  });

  /*
    The cold load: `SettingsPageContent` early-returns before the tabs render
    while zustand's `persist` has no active chapter. The jump waits for the
    switch to draw, so the officer still lands on it.
  */
  it("still lights the switch once the active chapter rehydrates", async () => {
    window.history.replaceState(null, "", "/settings?tab=events&module=events");
    activeChapterId = null;
    const { rerender } = render(<SettingsPage />);
    expect(
      screen.queryByRole("switch", { name: /^events$/i }),
    ).not.toBeInTheDocument();

    activeChapterId = "chap-1";
    rerender(<SettingsPage />);

    await waitFor(() => expect(eventsSwitch()).toHaveFocus());
  });

  // The jump gives up after a few seconds without its setting. It starts
  // only once the page draws, so a load slower than that still lands.
  it("still lights the switch after a cold load slower than the jump's wait", async () => {
    window.history.replaceState(null, "", "/settings?tab=events&module=events");
    activeChapterId = null;
    const now = vi.spyOn(performance, "now");
    now.mockReturnValue(0);
    const { rerender } = render(<SettingsPage />);
    // Ten seconds pass on the no-chapter state.
    await new Promise((resolve) => setTimeout(resolve, 50));
    now.mockReturnValue(10_000);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(new URLSearchParams(window.location.search).get("setting")).toBe(
      "module-events",
    );

    activeChapterId = "chap-1";
    rerender(<SettingsPage />);
    now.mockRestore();
    await waitFor(() => expect(eventsSwitch()).toHaveFocus());
  });
});

/**
 * The page holds its skeleton while the AI read's first attempt is out, so the
 * AI row doesn't push the rows down when it lands (#4308). A first attempt
 * that failed stops the hold: the read's retries take about seven seconds
 * against a 5xx, and the officer shouldn't sit through them (#4504).
 */
describe("settings while the AI read is out", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    searchParams = new URLSearchParams("tab=events&module=events");
    activeChapterId = "chap-1";
    mockCurrentChapter.mockReturnValue({
      data: { id: "chap-1", name: "Test", subscription_status: "active" },
      isPending: false,
      isError: false,
    });
  });

  it("holds the skeleton while the first attempt is in flight", () => {
    aiRead.current = {
      data: undefined,
      isPending: true,
      fetchStatus: "fetching",
      failureCount: 0,
    };
    render(<SettingsPage />);
    expect(screen.getByText("Loading chapter settings")).toBeInTheDocument();
    expect(
      screen.queryByRole("switch", { name: /^events$/i }),
    ).not.toBeInTheDocument();
  });

  it("draws the page once the first attempt has failed, while it retries", () => {
    aiRead.current = {
      data: undefined,
      isPending: true,
      fetchStatus: "fetching",
      failureCount: 1,
    };
    render(<SettingsPage />);
    expect(eventsSwitch()).toBeInTheDocument();
  });
});

/**
 * A new-report link from before the queue had a page of its own (#6031)
 * carried `?tab=chat#reported-messages`; it now opens the queue's page.
 */
describe("the old report-queue anchor", () => {
  beforeEach(() => {
    mockCurrentChapter.mockReturnValue({
      data: { id: "chap-1", name: "Test", subscription_status: "active" },
      isPending: false,
      isError: false,
    });
    searchParams = null;
    activeChapterId = "chap-1";
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  it("turns #reported-messages on the Chat page into its page", () => {
    window.history.replaceState(
      null,
      "",
      "/settings?tab=chat#reported-messages",
    );
    render(<SettingsPage />);
    expect(window.location.hash).toBe("");
    expect(new URLSearchParams(window.location.search).get("page")).toBe(
      "reports",
    );
  });

  it("turns #reported-messages on Chat admin into the queue's page", () => {
    window.history.replaceState(
      null,
      "",
      "/settings?tab=chat&page=chat-admin#reported-messages",
    );
    render(<SettingsPage />);
    expect(new URLSearchParams(window.location.search).get("page")).toBe(
      "reports",
    );
  });

  it("leaves a channel's address alone", () => {
    window.history.replaceState(
      null,
      "",
      "/settings?tab=chat&channel=c1#reported-messages",
    );
    render(<SettingsPage />);
    expect(new URLSearchParams(window.location.search).has("page")).toBe(false);
  });
});
