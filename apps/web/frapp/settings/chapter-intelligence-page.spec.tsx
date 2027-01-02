import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Settings = Record<string, unknown> | null;

const state = vi.hoisted(() => ({
  permissions: ["chapter-config:view"] as string[],
  consent: {} as unknown,
  settings: undefined as Settings | undefined,
  failed: false,
  /** One failure, as a read holds it: a new one each draw never settles. */
  error: new TypeError("Failed to fetch"),
  offline: false,
  update: vi.fn(),
  refetch: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
// The model reads these from their own modules, past the barrel.
vi.mock("@repo/hooks/use-user", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useMyPermissions: () => ({ data: { permissions: state.permissions } }),
}));
vi.mock("@repo/hooks/use-ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAiConsent: () => ({
    data: state.consent,
    error: null,
    errorUpdateCount: 0,
    fetchStatus: "idle",
    isFetching: false,
    refetch: vi.fn(),
  }),
  useAiChapterSettings: () => ({
    data: state.settings,
    error: state.failed ? state.error : null,
    errorUpdateCount: state.failed ? 1 : 0,
    fetchStatus: "idle",
    isFetching: false,
    refetch: state.refetch,
  }),
  useUpdateAiChapterSettings: () => ({
    mutateAsync: state.update,
    isPending: false,
  }),
}));
import { ChapterIntelligencePage } from "./chapter-intelligence-page";

const PRESIDENT: Settings = {
  meeting_notes: true,
  ask: true,
  chat_source: false,
  nudges: true,
  can_change: true,
  updated_at: null,
};

const switchFor = (name: string) => screen.getByRole("switch", { name });

/** Settings › Chapter › Frapp Intelligence (3F9, #7451; R15Settings). */
describe("Chapter › Frapp Intelligence", () => {
  beforeEach(() => {
    state.permissions = ["chapter-config:view"];
    state.consent = { state: "on" };
    state.settings = PRESIDENT;
    state.failed = false;
    state.offline = false;
    for (const fn of [state.update, state.refetch, toast]) fn.mockReset();
    state.update.mockResolvedValue({});
  });

  it("draws the four switches, the one that waits under its own, with their values", () => {
    render(<ChapterIntelligencePage />);
    const names = screen
      .getAllByRole("switch")
      .map((node) => node.getAttribute("aria-label"));
    expect(names).toEqual([
      "Minutes from notes",
      "More time on tasks",
      "Questions and requests",
      "Include channel messages",
    ]);
    expect(switchFor("Minutes from notes")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(switchFor("Include channel messages")).toHaveAttribute(
      "aria-checked",
      "false",
    );
  });

  it("saves a switch the moment it flips", async () => {
    render(<ChapterIntelligencePage />);
    await userEvent.click(switchFor("More time on tasks"));
    expect(state.update).toHaveBeenCalledWith({ nudges: false });
  });

  it("says a failed save in a toast", async () => {
    state.update.mockRejectedValue(new TypeError("Failed to fetch"));
    render(<ChapterIntelligencePage />);
    await userEvent.click(switchFor("More time on tasks"));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.stringMatching(/^Couldn't change the AI setting\. /),
      }),
    );
  });

  it("holds channel messages until Questions and requests is on", () => {
    state.settings = { ...PRESIDENT, ask: false };
    render(<ChapterIntelligencePage />);
    expect(switchFor("Include channel messages")).toBeDisabled();
    expect(
      screen.getByText(/Turn on Questions and requests first\./),
    ).toBeInTheDocument();
  });

  it("shows every switch as a fact with a lock for an officer who isn't the president, its word why", () => {
    state.settings = { ...PRESIDENT, can_change: false };
    render(<ChapterIntelligencePage />);
    // Facts, never greyed switches or a sentence under them.
    expect(
      screen.queryByRole("switch", { name: "Minutes from notes" }),
    ).toBeNull();
    const locks = screen.getAllByRole("button", {
      name: "President only",
    });
    expect(locks.length).toBeGreaterThan(1);
    for (const lock of locks) {
      expect(lock.parentElement).toHaveTextContent(/^(On|Off)$/);
    }
    expect(
      screen.queryByText(
        /Only the chapter president can turn these on or off\./,
      ),
    ).toBeNull();
  });

  it("locks the switches offline", () => {
    state.offline = true;
    render(<ChapterIntelligencePage />);
    expect(switchFor("Minutes from notes")).toBeDisabled();
  });

  it("draws its shape while it loads, and a retry when the read fails", async () => {
    state.settings = undefined;
    const { unmount } = render(<ChapterIntelligencePage />);
    expect(
      screen.getByLabelText(
        "Loading the chapter's Frapp Intelligence settings",
      ),
    ).toBeInTheDocument();
    unmount();
    state.failed = true;
    render(<ChapterIntelligencePage />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("says to reconnect when there is nothing read offline", () => {
    state.settings = undefined;
    state.failed = true;
    state.offline = true;
    render(<ChapterIntelligencePage />);
    expect(
      screen.getByText("Reconnect to see which AI features are on."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says so where the server has no AI, or the role can't open it", () => {
    state.consent = null;
    const { unmount } = render(<ChapterIntelligencePage />);
    expect(
      screen.getByText("AI features aren't available here."),
    ).toBeInTheDocument();
    unmount();
    state.permissions = ["members:view"];
    render(<ChapterIntelligencePage />);
    expect(
      screen.getByText(
        "Your role can't open the chapter's Frapp Intelligence settings.",
      ),
    ).toBeInTheDocument();
  });
});
