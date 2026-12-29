import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AskedToJoin } from "./asked-to-join";

/**
 * Who asked to join a council, over its members (#8757): each with their
 * address, Decline and Accept, the rest behind Show all, and the notices read
 * once the list is there. What a press sends is
 * `use-join-requests.spec.tsx`'s.
 */
const state = vi.hoisted(() => ({
  asks: {} as Record<string, unknown>,
  readNotices: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMarkJoinRequestNoticesSeen: state.readNotices,
}));
vi.mock("@repo/hooks/use-join-requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-join-requests")>()),
  useJoinRequests: () => state.asks,
}));

const SAM = {
  id: "ask-1",
  name: "Sam Reyes",
  school_email: "sam@northfield.edu",
  asked_at: "2026-12-28T15:00:00Z",
};
const asks = (more: Record<string, unknown> = {}) => ({
  count: 0,
  rows: [],
  shows: 3,
  showAll: null,
  loading: false,
  failed: false,
  error: null,
  retry: vi.fn(),
  retrying: false,
  answering: () => false,
  accept: vi.fn(),
  decline: vi.fn(),
  declining: null,
  ...more,
});
const draw = (more?: Record<string, unknown>) => {
  state.asks = asks(more);
  return { ...render(<AskedToJoin />), asks: state.asks };
};

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

describe("AskedToJoin", () => {
  it("has each with the address they proved, to accept or decline", async () => {
    const { asks: now } = draw({ count: 1, rows: [SAM] });
    expect(
      screen.getByRole("heading", { name: /^Asked to join/ }),
    ).toBeVisible();
    expect(screen.getByText("sam@northfield.edu")).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "Accept Sam Reyes" }),
    );
    expect(now.accept).toHaveBeenCalledWith(SAM);
    await userEvent.click(
      screen.getByRole("button", { name: "Decline Sam Reyes" }),
    );
    expect(now.decline).toHaveBeenCalledWith(SAM);
  });

  it("asks before a decline", async () => {
    const declining = {
      title: "Decline Sam Reyes?",
      confirm: vi.fn(),
      cancel: vi.fn(),
    };
    draw({ count: 1, rows: [SAM], declining });
    const dialog = within(
      screen.getByRole("dialog", { name: "Decline Sam Reyes?" }),
    );
    await userEvent.click(dialog.getByRole("button", { name: "Cancel" }));
    expect(declining.cancel).toHaveBeenCalled();
    expect(declining.confirm).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Decline" }));
    expect(declining.confirm).toHaveBeenCalled();
  });

  it("holds both buttons while an answer is on its way", () => {
    draw({ count: 1, rows: [SAM], answering: () => true });
    for (const name of ["Accept Sam Reyes", "Decline Sam Reyes"]) {
      expect(screen.getByRole("button", { name })).toHaveProperty(
        "ariaBusy",
        "true",
      );
    }
  });

  it("opens the rest", async () => {
    const open = vi.fn();
    draw({ count: 5, rows: [SAM], showAll: { label: "Show all 5", open } });
    await userEvent.click(screen.getByRole("button", { name: "Show all 5" }));
    expect(open).toHaveBeenCalled();
  });

  it("is nothing while nobody asks", () => {
    expect(draw().container).toBeEmptyDOMElement();
  });

  it("says it couldn't load, and tries again", async () => {
    const { asks: now } = draw({
      failed: true,
      error: { statusCode: 503, message: "down" },
    });
    expect(screen.getByText("Couldn't load who asked to join")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(now.retry).toHaveBeenCalled();
  });

  it.each([
    ["not while it loads", { loading: true }, false],
    ["not when it couldn't", { failed: true, error: new Error("down") }, false],
    ["once it shows them", { count: 1, rows: [SAM] }, true],
    ["once someone else has answered", {}, true],
  ])("reads the notices of who asked: %s (#9332)", (_when, more, reads) => {
    draw(more);
    expect(state.readNotices).toHaveBeenCalledTimes(reads ? 1 : 0);
    if (reads) {
      expect(state.readNotices).toHaveBeenCalledWith(
        expect.objectContaining({ shows: 3 }),
      );
    }
  });
});
