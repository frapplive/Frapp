import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MeetingMinutesView } from "@repo/hooks/event-minutes";

/**
 * Posted minutes with no event on their own phone screen (#7809), web's
 * `MeetingMinutesPage`. What the minutes say is `useMeetingMinutes`'s, and
 * its parts and the card are the event screen's own parts, each specified
 * where it lives; these pin what this screen puts together and where it
 * sends minutes that belong elsewhere.
 */
const state = vi.hoisted(() => ({
  view: { status: "loading" } as unknown,
  replace: vi.fn(),
  push: vi.fn(),
  back: vi.fn(),
  canGoBack: true,
  /** What the screen does once Delete minutes lands. */
  deleted: undefined as (() => void) | undefined,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    // In front for as long as it is drawn.
    useFocusEffect: (effect: () => undefined | (() => void)) =>
      useEffect(effect, [effect]),
    useRouter: () => ({
      back: state.back,
      canGoBack: () => state.canGoBack,
      push: state.push,
      replace: state.replace,
    }),
  };
});
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useMeetingMinutes: () => state.view,
}));
// The color its meeting's ticket takes: `minutes-ticket.spec.tsx`'s.
vi.mock("@repo/hooks/minutes-ticket", async (importOriginal) => {
  const real =
    await importOriginal<typeof import("@repo/hooks/minutes-ticket")>();
  return {
    ...real,
    useMinutesTicket: (meeting: Parameters<typeof real.minutesTicketOf>[0]) =>
      real.minutesTicketOf(
        meeting,
        { event_timing: "timed", event_start_date: null, event_end_date: null },
        "sky",
        new Date(2026, 10, 30),
      ),
  };
});
vi.mock("@repo/hooks/minutes-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/minutes-page")>()),
  useYoursBoxes: () => () => "open",
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: null, loading: false }),
}));
vi.mock("@repo/hooks", async () => {
  const names = await vi.importActual<
    typeof import("@repo/hooks/display-names")
  >("@repo/hooks/display-names");
  const minutes = await vi.importActual<
    typeof import("@repo/hooks/resources-minutes")
  >("@repo/hooks/resources-minutes");
  return {
    ...names,
    minutesOpening: minutes.minutesOpening,
    useViewerUserId: () => "me",
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  };
});
vi.mock("@/frapp/minutes/minutes-menu", () => ({
  useMinutesMenu: ({ onDeleted }: { onDeleted?: () => void }) => {
    state.deleted = onDeleted;
    return { entriesFor: () => ({ rows: [], last: [] }), dialogs: null };
  },
}));
// Its sheet is `link-meeting.spec.tsx`'s; pressing it here is its Undo.
vi.mock("@/frapp/minutes/link-meeting", async () => {
  const { Text } = await import("react-native");
  return {
    LinkMeeting: ({ onUndone }: { onUndone?: () => void }) => (
      <Text onPress={onUndone}>Link pill</Text>
    ),
  };
});
vi.mock("@/frapp/minutes/minutes-readers", async () => {
  const { Text } = await import("react-native");
  return {
    MinutesFoot: ({ writtenBy }: { writtenBy: string | null }) => (
      <Text>{writtenBy}</Text>
    ),
  };
});
vi.mock("@/frapp/events/suggested-task-card", async () => {
  const { Text } = await import("react-native");
  return { SuggestedTaskCard: () => <Text>Suggested tasks</Text> };
});

import { MeetingMinutesScreen } from "@/frapp/events/meeting-minutes";
import { PLACE_PATHS } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";

type Posted = Extract<MeetingMinutesView, { status: "posted" }>;

function posted(canEdit = false): Posted {
  return {
    status: "posted",
    meeting: {
      id: "m1",
      event_id: null,
      event_name: "Retreat planning",
      event_start_time: "2026-11-29T12:00:00Z",
      status: "posted",
      can_edit: canEdit,
    } as Posted["meeting"],
    writtenBy: "Written by Elias Brandt.",
    canEdit,
    inShort: { heading: "In short", lines: ["The retreat is in March."] },
    yours: [],
    comingUp: [],
    canAdd: false,
    decisions: [],
    tabled: [],
    parts: [{ part: "announcements", label: "Announcements", count: "2" }],
    tasks: { status: "loading" },
  };
}

describe("posted minutes with no event on the phone (#7809)", () => {
  // A date is said without its year only in that year.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 10, 30) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.view = { status: "loading" };
    state.replace.mockReset();
    state.push.mockReset();
    state.back.mockReset();
    state.canGoBack = true;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MeetingMinutesScreen meetingId="m1" />
        </FrappUi>,
      );
    });
    return tree!;
  };

  it("draws their ticket, the card, what happened, a row for the rest and who wrote them", async () => {
    state.view = posted();
    await draw();
    const lines = screenText(tree!).split("\n");
    const order = [
      "Retreat planning",
      "Sunday, November 29",
      "Suggested tasks",
      "In short",
      "The retreat is in March.",
      "Announcements",
      "Written by Elias Brandt.",
    ].map((line) => lines.lastIndexOf(line));
    expect(order).not.toContain(-1);
    expect(order.slice(1)).toEqual([...order.slice(1)].sort((a, b) => a - b));
    // With no event there is nobody to have come, and no day on the stub.
    expect(lines).not.toContain("People");
    expect(drawnSymbols(tree!.root).map(({ name }) => name)).toContain(
      "calendar",
    );
    expect(lines).not.toContain("Link pill");
  });

  it("offers Link a meeting to who can edit them, and its Undo comes back here", async () => {
    state.view = posted(true);
    await draw();
    const pill = tree!.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        node.props.children === "Link pill",
    );
    act(() => pill.props.onPress());
    expect(state.replace).toHaveBeenCalledWith("/meeting?id=m1");
  });

  it("goes back once its minutes are deleted, or to Calendar with nothing to go back to", async () => {
    state.view = posted(true);
    await draw();
    act(() => state.deleted!());
    expect(state.back).toHaveBeenCalledTimes(1);
    state.canGoBack = false;
    act(() => state.deleted!());
    expect(state.replace).toHaveBeenCalledWith(PLACE_PATHS.calendar);
  });

  it("pushes a row's part by the minutes' id", async () => {
    state.view = posted();
    await draw();
    const row = tree!.root.find(
      (node) =>
        typeof node.props.onPress === "function" &&
        node.props.accessibilityLabel === "Announcements",
    );
    act(() => row.props.onPress());
    expect(state.push).toHaveBeenCalledWith(
      "/minutes-part?meeting=m1&part=announcements",
    );
  });

  it("sends minutes with an event, or a draft, on in its place", async () => {
    state.view = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: "e1", status: "posted" },
    };
    await draw();
    expect(state.replace).toHaveBeenCalledWith("/event?id=e1");
    act(() => tree?.unmount());
    state.view = {
      status: "elsewhere",
      meeting: { id: "m1", event_id: null, status: "draft" },
    };
    await draw();
    expect(state.replace).toHaveBeenCalledWith("/minutes?id=m1");
  });

  it("says minutes that are gone are gone", async () => {
    state.view = { status: "none" };
    await draw();
    expect(screenText(tree!)).toContain("These minutes aren't here.");
  });
});
