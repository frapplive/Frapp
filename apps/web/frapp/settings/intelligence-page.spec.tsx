import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_SWITCHES, aiSwitchesInEffect } from "@repo/validation";

const state = vi.hoisted(() => ({
  consent: { answer: "yes" } as { answer: string } | null | undefined,
  consentFailed: false,
  /** One failure, as a read holds it: a new one each draw never settles. */
  error: new TypeError("Failed to fetch"),
  offline: false,
  permissions: [] as string[],
  chapterSettings: undefined as unknown,
  notNow: vi.fn(),
  ensureConsent: vi.fn(),
  deleteAll: vi.fn(),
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
vi.mock("../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: state.ensureConsent,
    consentDialog: null,
  }),
}));
// The model reads these from their own modules, past the barrel.
vi.mock("@repo/hooks/use-ask-history", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDeleteAllAskConversations: () => ({ mutateAsync: state.deleteAll }),
}));
vi.mock("@repo/hooks/use-ai", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useAiConsent: () => ({
    data: state.consentFailed ? undefined : state.consent,
    error: state.consentFailed ? state.error : null,
    errorUpdateCount: state.consentFailed ? 1 : 0,
    fetchStatus: "idle",
    isFetching: false,
    refetch: state.refetch,
  }),
  useFrappAiChoice: () => ({ notNow: state.notNow }),
  useAiChapterSettings: () => ({ data: state.chapterSettings }),
}));
vi.mock("@repo/hooks/use-chapters", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useCurrentChapter: () => ({ data: { name: "Northfield" } }),
}));

import { IntelligencePage as Page } from "./intelligence-page";

const CONTEXT = {
  platform: "web" as const,
  newSettings: true,
  aiAvailable: true,
  isModuleEnabled: () => true,
};

/** The page as the window opens it, with the viewer's permissions. */
function IntelligencePage() {
  return <Page context={{ ...CONTEXT, permissions: state.permissions }} />;
}

/** Your Frapp Intelligence page in the new look (3F3, #7445; R15Settings). */
describe("Frapp Intelligence", () => {
  beforeEach(() => {
    state.consent = { answer: "yes" };
    state.consentFailed = false;
    state.offline = false;
    state.permissions = [];
    // Three of the chapter's four switches on.
    state.chapterSettings = {
      meeting_notes: true,
      ask: true,
      chat_source: false,
      nudges: true,
    };
    for (const fn of [
      state.notNow,
      state.ensureConsent,
      state.deleteAll,
      state.refetch,
      toast,
    ]) {
      fn.mockReset();
    }
    state.notNow.mockResolvedValue(undefined);
  });

  it("on: the switch, then Delete your threads", () => {
    render(<IntelligencePage />);
    expect(
      screen.getByRole("switch", { name: "Frapp Intelligence" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("button", { name: "Delete your threads" }),
    ).toBeInTheDocument();
  });

  it("asks before deleting your threads, then says how many went", async () => {
    let answer!: (count: number) => void;
    state.deleteAll.mockReturnValue(
      new Promise<number>((resolve) => (answer = resolve)),
    );
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete your threads" }),
    );
    expect(state.deleteAll).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Delete your threads?" });
    expect(dialog).toHaveTextContent("in Northfield");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.deleteAll).toHaveBeenCalled();
    // The question can't be left while they are being deleted.
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(dialog).toBeInTheDocument();
    await act(async () => answer(3));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Deleted 3 threads" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("can't delete your threads offline", async () => {
    state.offline = true;
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete your threads" }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^Delete/,
      }),
    );
    expect(state.deleteAll).not.toHaveBeenCalled();
  });

  it("says when deleting your threads failed", async () => {
    state.deleteAll.mockRejectedValue(new Error("no"));
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete your threads" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't delete your threads.",
        tone: "error",
      }),
    );
  });

  it("off: one row, and turning it on opens Meet Frapp Intelligence", async () => {
    state.consent = { answer: "no" };
    state.ensureConsent.mockResolvedValue(true);
    render(<IntelligencePage />);
    expect(screen.queryByText("Delete your threads")).toBeNull();
    await userEvent.click(
      screen.getByRole("switch", { name: "Frapp Intelligence" }),
    );
    expect(state.ensureConsent).toHaveBeenCalled();
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Frapp Intelligence is on" }),
      ),
    );
  });

  it("turns off at once", async () => {
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("switch", { name: "Frapp Intelligence" }),
    );
    expect(state.notNow).toHaveBeenCalled();
  });

  it("gives the president the chapter's switches under its name, with how many are on", () => {
    state.permissions = ["*"];
    render(<IntelligencePage />);
    expect(screen.getByText("Northfield")).toBeInTheDocument();
    const door = screen.getByRole("link", { name: "What the chapter has on" });
    expect(door).toHaveAttribute("href", "/settings/chapter/intelligence");
    const row = door.closest(".ui-row-row") as HTMLElement;
    expect(aiSwitchesInEffect(state.chapterSettings as never)).toBe(3);
    expect(AI_SWITCHES).toHaveLength(4);
    expect(row).toHaveTextContent("3 of 4");
  });

  it("keeps the president's door while their own switch is off", () => {
    state.permissions = ["*"];
    state.consent = { answer: "no" };
    render(<IntelligencePage />);
    expect(
      screen.getByRole("link", { name: "What the chapter has on" }),
    ).toBeInTheDocument();
  });

  it("gives no door to a member who can't read the chapter's switches", () => {
    // A config reader has the page read-only since #7900, as today's AI tab.
    state.permissions = ["members:view"];
    render(<IntelligencePage />);
    expect(screen.queryByText("What the chapter has on")).toBeNull();
  });

  it("draws nothing where the server has no AI", () => {
    state.consent = null;
    const { container } = render(<IntelligencePage />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says a failed read with a retry, and offline without one", async () => {
    state.consentFailed = true;
    const { unmount } = render(<IntelligencePage />);
    expect(
      screen.getByText("Couldn't load your Frapp Intelligence setting"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
    unmount();
    state.offline = true;
    render(<IntelligencePage />);
    expect(
      screen.getByText("Reconnect to see whether Frapp Intelligence is on."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("holds the switch offline", () => {
    state.offline = true;
    render(<IntelligencePage />);
    expect(
      screen.getByRole("switch", { name: "Frapp Intelligence" }),
    ).toBeDisabled();
  });
});
