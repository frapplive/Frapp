import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { router } from "expo-router";

const state = vi.hoisted(() => ({
  rows: null as unknown[] | null,
  picked: "none",
  failed: false,
  pick: vi.fn(),
  markTaken: vi.fn(),
  start: vi.fn(),
}));

// New minutes' reads and pick are the shared hook's (its own spec); here,
// what the phone screen draws from them and where Write minutes goes.
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useNewMinutes: () => ({
    rows: state.rows,
    picked: state.picked,
    pick: state.pick,
    failed: state.failed,
    error: undefined,
    retrying: false,
    retry: vi.fn(),
    markTaken: state.markTaken,
  }),
}));
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/start-minutes")>()),
  useStartMinutes: () => ({ start: state.start, isPending: false }),
}));
const said = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(said.toast),
}));

import { NEW_MINUTES_WORDS } from "@repo/hooks";
import { MinutesStartError } from "@repo/hooks/start-minutes";
import { NewMinutesScreen } from "@/frapp/minutes/new-minutes-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

const CHAPTER_MEETING = {
  eventId: "e1",
  name: "Chapter meeting",
  day: { month: "Dec", date: "13" },
  color: "amber",
  when: "Sunday, December 13 at 6:48 PM",
  opening: null,
  mark: null,
  taken: false,
};

let tree: ReactTestRenderer | undefined;
const { press } = pressByLabel(() => tree!);
const draw = async () => {
  await act(async () => {
    tree = create(
      <FrappUi>
        <NewMinutesScreen />
      </FrappUi>,
    );
  });
};

beforeEach(() => {
  vi.clearAllMocks();
  state.rows = [CHAPTER_MEETING];
  state.picked = "e1";
  state.failed = false;
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = undefined;
});

describe("New minutes on the phone (#8191)", () => {
  it("lists the recent meetings as tickets, one picked, and No meeting yet under them", async () => {
    await draw();
    const words = screenText(tree!);
    expect(words).toContain(NEW_MINUTES_WORDS.heading);
    expect(words).toContain("Chapter meeting");
    expect(words).toContain(NEW_MINUTES_WORDS.noMeeting);
    const picks = tree!.root.findAll(
      (node) =>
        typeof node.type === "string" &&
        node.props.accessibilityRole === "radio",
    );
    expect(picks.map((node) => node.props.accessibilityState)).toEqual([
      { checked: true },
    ]);
  });

  it("starts minutes on the picked meeting and opens the editor in its place", async () => {
    state.start.mockResolvedValue({
      id: "m1",
      eventName: "Chapter meeting",
      existing: false,
    });
    await draw();
    await press(NEW_MINUTES_WORDS.write);
    expect(state.start).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e1", name: "Chapter meeting" },
    });
    expect(router.replace).toHaveBeenCalledWith("/minutes?id=m1");
  });

  it("starts minutes with no meeting at once from its row, whatever is picked", async () => {
    state.start.mockResolvedValue({ id: "m2", eventName: "", existing: false });
    await draw();
    await press(NEW_MINUTES_WORDS.noMeeting);
    expect(state.start).toHaveBeenCalledWith({ kind: "none" });
    expect(router.replace).toHaveBeenCalledWith("/minutes?id=m2");
  });

  it("opens the minutes a meeting already has, in place of picking it", async () => {
    state.rows = [
      {
        ...CHAPTER_MEETING,
        opening: { kind: "event", eventId: "e1" },
        mark: "posted",
      },
    ];
    state.picked = "none";
    await draw();
    expect(
      tree!.root.findAll((node) => node.props.accessibilityRole === "radio"),
    ).toEqual([]);
    await press(NEW_MINUTES_WORDS.openLabel("Chapter meeting"));
    expect(state.start).not.toHaveBeenCalled();
  });

  it("waits for a pick to write", async () => {
    state.picked = "none";
    await draw();
    await press(NEW_MINUTES_WORDS.write);
    expect(state.start).not.toHaveBeenCalled();
  });

  it("says so when someone started them meanwhile, and marks the row", async () => {
    state.start.mockRejectedValue(
      new MinutesStartError("Someone already started these minutes.", true),
    );
    await draw();
    await press(NEW_MINUTES_WORDS.write);
    expect(state.markTaken).toHaveBeenCalledWith("e1");
    expect(said.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Someone already started these minutes.",
      }),
    );
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("waits to write while the meetings load", async () => {
    state.rows = null;
    await draw();
    await press(NEW_MINUTES_WORDS.write);
    expect(state.start).not.toHaveBeenCalled();
  });

  it("still writes minutes with no meeting when the meetings didn't load", async () => {
    state.rows = null;
    state.failed = true;
    state.picked = "none";
    state.start.mockResolvedValue({ id: "m3", eventName: "", existing: false });
    await draw();
    await press(NEW_MINUTES_WORDS.noMeeting);
    expect(state.start).toHaveBeenCalledWith({ kind: "none" });
    expect(router.replace).toHaveBeenCalledWith("/minutes?id=m3");
  });
});
