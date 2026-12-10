import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("../ui/toast", () => ({ toast }));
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
    usePermissionList: () => state.permissions,
    useAiChapterSettings: () => ({ data: state.chapterSettings }),
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
  };
});

import { IntelligencePage } from "./intelligence-page";

/** Your Frapp Intelligence page in the new look (3F3, #7445; R15Settings). */
describe("Frapp Intelligence", () => {
  beforeEach(() => {
    state.consent = { answer: "yes" };
    state.consentFailed = false;
    state.permissions = [];
    state.chapterSettings = {};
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

  it("on: the switch, then Delete your History", () => {
    render(<IntelligencePage />);
    expect(
      screen.getByRole("switch", { name: "Frapp Intelligence" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("button", { name: "Delete your History" }),
    ).toBeInTheDocument();
  });

  it("asks before deleting your History, then says how many went", async () => {
    state.deleteAll.mockImplementation(
      (_: unknown, { onSuccess }: { onSuccess: (count: number) => void }) =>
        onSuccess(3),
    );
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete your History" }),
    );
    expect(state.deleteAll).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog", { name: "Delete your History?" });
    expect(dialog).toHaveTextContent("in Northfield");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Delete" }),
    );
    expect(state.deleteAll).toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith({ line: "Deleted 3 chats" });
  });

  it("says when deleting your History failed", async () => {
    state.deleteAll.mockImplementation(
      (_: unknown, { onError }: { onError: () => void }) => onError(),
    );
    render(<IntelligencePage />);
    await userEvent.click(
      screen.getByRole("button", { name: "Delete your History" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(toast).toHaveBeenCalledWith({
      line: "Couldn't delete your History. Try again.",
    });
  });

  it("off: one row, and turning it on opens Meet Frapp Intelligence", async () => {
    state.consent = { answer: "no" };
    state.ensureConsent.mockResolvedValue(true);
    render(<IntelligencePage />);
    expect(screen.queryByText("Delete your History")).toBeNull();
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

  it("gives an officer the chapter's switches under its name", () => {
    state.permissions = ["chapter-config:view"];
    render(<IntelligencePage />);
    expect(screen.getByText("Northfield")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "What the chapter has on" }),
    ).toBeInTheDocument();
  });

  it("gives a member no door to the chapter's switches", () => {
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
