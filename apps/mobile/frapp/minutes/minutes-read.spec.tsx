import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PostedMinutes } from "@repo/hooks/event-minutes";

/**
 * What happened at a meeting, on its page (#9147), web's `MinutesRead`
 * (`apps/web/frapp/minutes/minutes-read.tsx`). What each part says is
 * `useEventMinutes`'s, specified where it lives; these pin what is drawn from
 * it and where each press goes.
 */
const state = vi.hoisted(() => ({ push: vi.fn(), tick: vi.fn() }));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: state.push }),
}));
vi.mock("@repo/hooks/minutes-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-page")>()),
  useYoursBoxes:
    () =>
    ({ taskId, title }: { taskId: string | null; title: string }) =>
      taskId
        ? {
            done: false,
            label: `Mark ${title} done`,
            track: "Tick",
            onPress: state.tick,
          }
        : "open",
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  return {
    ...names,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({
      avatarTintFor: () => null,
      avatarFor: () => null,
      nameFor: (id: string) =>
        ({ u2: "Tess Vaughn", u3: "Sam Whitlock" })[id] ?? id,
      byId: {},
    }),
  };
});

import { handedEventFormName } from "@repo/chat-core/event-form";
import { MINUTES_HEADINGS, MINUTES_PAGE_COPY } from "@repo/validation";
import { MinutesRead, MinutesRows } from "@/frapp/minutes/minutes-read";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Posted minutes, everything in them. Made-up words only. */
function posted(over: Partial<PostedMinutes> = {}): PostedMinutes {
  return {
    meeting: { id: "m1" } as PostedMinutes["meeting"],
    writtenBy: null,
    canEdit: false,
    inShort: {
      heading: "In short",
      lines: ["Formal moves to Saturday, February 20."],
    },
    yours: [
      {
        index: 0,
        title: "Submit your spring housing form",
        line: "Due Thursday, December 3",
        status: "todo",
        taskId: null,
      },
      {
        index: 1,
        title: "Bring two folding tables",
        line: "Overdue",
        status: "overdue",
        taskId: "t1",
      },
    ],
    comingUp: [
      {
        date: "2026-12-12",
        title: "Gift Exchange",
        day: { month: "Dec", date: "12" },
        line: "Saturday at 7:00 PM",
        color: "coral",
        eventId: "e9",
      },
      {
        date: "2026-12-19",
        title: "Winter formal",
        day: { month: "Dec", date: "19" },
        line: "Saturday",
        color: "plain",
        eventId: null,
      },
    ],
    canAdd: false,
    decisions: [
      {
        title: "Three people on each kitchen crew",
        text: "Every member takes three or four nights.",
        outcome: "passed",
        vote: { words: "Passed 31 to 5", share: 31 / 36 },
      },
      { title: "Second decision", text: null, outcome: "failed", vote: null },
      { title: "Third decision", text: null, outcome: "passed", vote: null },
      { title: "Fourth decision", text: null, outcome: "passed", vote: null },
      { title: "Fifth decision", text: null, outcome: "passed", vote: null },
    ],
    tabled: [
      { text: "A second washer", from: "Tabled from Sunday, November 22" },
    ],
    parts: [],
    tasks: { status: "loading" },
    ...over,
  };
}

describe("a past meeting's minutes on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (over: Partial<PostedMinutes> = {}) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesRead minutes={posted(over)} />
        </FrappUi>,
      );
    });
  };
  const labelled = (label: string) =>
    tree!.root.findAll(
      (node) =>
        node.props.accessibilityLabel === label &&
        typeof node.props.onPress === "function",
    );
  const press = async (label: string) => {
    const [target] = labelled(label);
    expect(target, label).toBeDefined();
    await act(async () => target!.props.onPress());
  };

  it("reads In short, the reader's own, what is coming up, then what was decided and put off", async () => {
    await draw();
    const lines = screenText(tree!).split("\n");
    const order = [
      "In short",
      "Formal moves to Saturday, February 20.",
      MINUTES_HEADINGS.yours,
      "Submit your spring housing form",
      MINUTES_HEADINGS.comingUp,
      "Gift Exchange",
      MINUTES_HEADINGS.decided,
      "Every member takes three or four nights.",
      "Passed 31 to 5",
      MINUTES_HEADINGS.tabled,
      "Tabled from Sunday, November 22",
    ].map((line) => lines.indexOf(line));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it("draws nothing for a part with nothing in it", async () => {
    await draw({
      inShort: null,
      yours: [],
      comingUp: [],
      decisions: [],
      tabled: [],
    });
    expect(screenText(tree!)).toBe("");
  });

  it("opens the task one of theirs became, and ticks it where it is", async () => {
    await draw();
    await press("Bring two folding tables, Overdue");
    expect(state.push).toHaveBeenCalledWith("/task?id=t1");
    await press("Mark Bring two folding tables done");
    expect(state.tick).toHaveBeenCalled();
    // One that never became a task has nothing to open.
    expect(
      labelled("Submit your spring housing form, Due Thursday, December 3"),
    ).toEqual([]);
  });

  it("opens a coming date's event, and offers Add on one with none only to who may make it (#7008)", async () => {
    await draw();
    await press("Gift Exchange, Saturday at 7:00 PM");
    expect(state.push).toHaveBeenCalledWith("/event?id=e9");
    const add = MINUTES_PAGE_COPY.addLabel("Winter formal");
    expect(labelled(add)).toEqual([]);
    act(() => tree!.unmount());
    await draw({ canAdd: true });
    expect(labelled(MINUTES_PAGE_COPY.addLabel("Gift Exchange"))).toEqual([]);
    await press(add);
    expect(state.push).toHaveBeenCalledWith("/event-new?day=2026-12-19");
    // New event opens on that day, named for the date's words.
    expect(handedEventFormName("2026-12-19")).toBe("Winter formal");
    expect(handedEventFormName("2026-12-20")).toBeUndefined();
  });

  it("shows three decisions, then all of them", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("Fifth decision");
    await press(MINUTES_PAGE_COPY.showAll(5));
    expect(screenText(tree!)).toContain("Fifth decision");
    await press(MINUTES_PAGE_COPY.showFewer);
    expect(screenText(tree!)).not.toContain("Fifth decision");
  });

  it("opens each other part off its own row, with its count", async () => {
    const onOpen = vi.fn();
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesRows
            rows={[
              {
                part: "discussion_log",
                label: "Discussion",
                count: "2 topics",
              },
              { part: "transcript", label: "Transcript", count: null },
            ]}
            onOpen={onOpen}
          />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain("2 topics");
    await press("Transcript");
    expect(onOpen).toHaveBeenCalledWith("transcript");
  });
});
