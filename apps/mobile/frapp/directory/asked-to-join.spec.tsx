import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Who asked to join a council, over its members on the phone (#8757), web's
 * `asked-to-join.spec.tsx`: each with their address, Decline and Accept, the
 * rest behind Show all, and the notices read once the list is there.
 */
const state = vi.hoisted(() => ({
  asks: {} as Record<string, unknown>,
  readNotices: vi.fn(),
}));

vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useMarkJoinRequestNoticesSeen: state.readNotices,
}));
vi.mock("@repo/hooks/use-join-requests", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-join-requests")>()),
  useJoinRequests: () => state.asks,
}));

import { AskedToJoin } from "@/frapp/directory/asked-to-join";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

const SAM = {
  id: "ask-1",
  name: "Sam Reyes",
  school_email: "sam@northfield.edu",
  asked_at: "2026-12-28T15:00:00Z",
};
let tree: ReactTestRenderer | undefined;
const draw = async (more: Record<string, unknown> = {}) => {
  const asks = {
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
  };
  state.asks = asks;
  await act(async () => {
    tree = create(
      <FrappUi>
        <AskedToJoin />
      </FrappUi>,
    );
  });
  return asks;
};
const text = () => screenText(tree!);
const press = async (label: string) => {
  const node = tree!.root.find(
    (each) =>
      typeof each.props.onPress === "function" &&
      each.props.accessibilityLabel === label,
  );
  await act(async () => node.props.onPress());
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("who asked to join, on the phone", () => {
  it("has each with the address they proved, to accept or decline", async () => {
    const { accept, decline } = await draw({ count: 1, rows: [SAM] });
    expect(text()).toContain("Asked to join");
    expect(text()).toContain("sam@northfield.edu");
    await press("Accept Sam Reyes");
    expect(accept).toHaveBeenCalledWith(SAM);
    await press("Decline Sam Reyes");
    expect(decline).toHaveBeenCalledWith(SAM);
  });

  it("asks before a decline", async () => {
    const declining = {
      title: "Decline Sam Reyes?",
      confirm: vi.fn(),
      cancel: vi.fn(),
    };
    await draw({ count: 1, rows: [SAM], declining });
    expect(text()).toContain("Decline Sam Reyes?");
    await press("Cancel");
    expect(declining.cancel).toHaveBeenCalled();
    expect(declining.confirm).not.toHaveBeenCalled();
    await press("Decline");
    expect(declining.confirm).toHaveBeenCalled();
  });

  it("opens the rest", async () => {
    const open = vi.fn();
    await draw({
      count: 5,
      rows: [SAM],
      showAll: { label: "Show all 5", open },
    });
    await press("Show all 5");
    expect(open).toHaveBeenCalled();
  });

  it("is nothing while nobody asks", async () => {
    await draw();
    expect(text()).not.toContain("Asked to join");
  });

  it("says it couldn't load, and tries again", async () => {
    const { retry } = await draw({
      failed: true,
      error: { statusCode: 503, message: "down" },
    });
    expect(text()).toContain("Couldn't load who asked to join");
    await press("Try again");
    expect(retry).toHaveBeenCalled();
  });

  it.each([
    ["not while it loads", { loading: true }, false],
    ["not when it couldn't", { failed: true, error: new Error("down") }, false],
    ["once it shows them", { count: 1, rows: [SAM] }, true],
    ["once someone else has answered", {}, true],
  ])(
    "reads the notices of who asked: %s (#9332)",
    async (_when, more, reads) => {
      await draw(more);
      expect(state.readNotices.mock.calls.length > 0).toBe(reads);
      if (reads) {
        expect(state.readNotices).toHaveBeenCalledWith(
          expect.objectContaining({ shows: 3 }),
        );
      }
    },
  );
});
