import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_SWITCHES, aiSwitchesInEffect } from "@repo/validation";

const state = vi.hoisted(() => ({
  consent: { answer: "yes" } as { answer: string } | null | undefined,
  consentFailed: false,
  permissions: [] as string[],
  chapterSettings: undefined as unknown,
  notNow: vi.fn(),
  ensureConsent: vi.fn(),
  deleteAll: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: false }),
}));
vi.mock("../ask/meet-dialog", () => ({
  useMeetGate: () => ({
    ensureConsent: state.ensureConsent,
    consentDialog: null,
  }),
}));
vi.mock("@repo/hooks/use-ask-history", () => ({
  useDeleteAllAskConversations: () => ({
    mutate: state.deleteAll,
    isPending: false,
  }),
}));
vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useAiConsent: () => ({
      data: state.consentFailed ? undefined : state.consent,
      isPending: false,
      isError: state.consentFailed,
      isFetching: false,
      error: new Error("no"),
      refetch: vi.fn(),
    }),
    useFrappAiChoice: () => ({ notNow: state.notNow, pending: false }),
    useAiChapterSettings: () => ({ data: state.chapterSettings }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
  };
});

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
    state.deleteAll.mockImplementation(
      (_: unknown, { onSuccess }: { onSuccess: (count: number) => void }) =>
        onSuccess(3),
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
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Deleted 3 threads" }),
    );
  });

  it("says when deleting your threads failed", async () => {
    state.deleteAll.mockImplementation(
      (_: unknown, { onError }: { onError: () => void }) => onError(),
    );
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
      expect(toast).toHaveBeenCalledWith({ line: "Frapp Intelligence is on" }),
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
    const row = door.closest("[class*='fr:min-h-row']") as HTMLElement;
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

  it("says a failed read", () => {
    state.consentFailed = true;
    render(<IntelligencePage />);
    expect(
      screen.getByText("Couldn't load your Frapp Intelligence setting"),
    ).toBeInTheDocument();
  });
});
