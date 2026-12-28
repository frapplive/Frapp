import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  EventMinutes,
  MinutesPartPage,
  MinutesPeople,
} from "@repo/hooks/event-minutes";
import type { EventPage } from "@repo/hooks/event-page";

/**
 * A part of a meeting's minutes on its own phone screen (#7287), web's
 * `MinutesPartPage` (`apps/web/frapp/events/minutes-part.tsx`). What a part
 * holds is `useMinutesPart`'s and the find is `transcriptFind`'s, each
 * specified where it lives; these pin what the screen draws from them.
 */
const state = vi.hoisted(() => ({
  page: { status: "loading" } as MinutesPartPage,
  meetingPage: { status: "loading" } as MinutesPartPage,
  elsewhere: null as unknown,
  replace: vi.fn(),
  /** The meeting's own event, for its agenda and who came. */
  event: { status: "loading" } as EventPage,
  people: null as MinutesPeople | null,
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("expo-router", () => ({
  useRouter: () => ({ back: vi.fn(), push: vi.fn(), replace: state.replace }),
}));
// What each draws is its own spec's: here, which one the page is.
vi.mock("./event-agenda", async () => {
  const { Text } = await import("react-native");
  return {
    useEventAgendaHere: () => ({}),
    AgendaTabPanel: () => <Text>The agenda</Text>,
  };
});
vi.mock("./take-attendance", async () => {
  const { Text } = await import("react-native");
  return { AttendanceMarking: () => <Text>Marking attendance</Text> };
});
vi.mock("./event-people", async () => {
  const { Text } = await import("react-native");
  return { EventPeople: () => <Text>Everyone invited</Text> };
});
vi.mock("../minutes/minutes-tasks", async () => {
  const { Text } = await import("react-native");
  return {
    MinutesTasks: ({ meetingId }: { meetingId: string }) => (
      <Text>{`Tasks of ${meetingId}`}</Text>
    ),
  };
});
vi.mock("@repo/hooks/event-page", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-page")>()),
  useEventPage: () => state.event,
}));
vi.mock("@repo/hooks/event-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/event-minutes")>()),
  useEventMinutes: (): EventMinutes => ({ status: "none" }),
  useMinutesPeople: () => state.people,
  useMinutesPart: () => state.page,
  useMeetingMinutesPart: () => ({
    page: state.meetingPage,
    elsewhere: state.elsewhere,
  }),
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
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: undefined }),
    useMemberDisplayNames: () => ({ avatarTintFor: () => null }),
  };
});

import {
  MINUTES_PAGE_COPY,
  transcriptTurns,
  type MinutesPart,
} from "@repo/validation";
import { MinutesPartScreen } from "@/frapp/events/minutes-part";
import { Chip } from "@repo/ui/phone/chip";
import { Face } from "@repo/ui/phone/face";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { FrappUi } from "@/frapp/ui/provider";
import { Screen } from "@/frapp/ui/screen";
import { screenText } from "@/test/screen-text";

type Ready = Extract<MinutesPartPage, { status: "ready" }>;

function ready(body: Ready["body"], title = "Transcript"): Ready {
  return {
    status: "ready",
    meetingId: "m1",
    title,
    subtitle: "Chapter · Sunday, November 29 · 3 voices",
    eventName: "Chapter",
    body,
  };
}

const TRANSCRIPT = transcriptTurns(
  [
    "Elias Brandt: Next is kitchen crews.",
    "Speaker 4: Does that mean more nights for each of us?",
    "Tess Vaughn: Three or four a semester.",
  ].join("\n"),
);

describe("a part of the minutes on the phone", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    state.page = { status: "loading" };
    state.event = { status: "loading" };
    state.people = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (part: MinutesPart = "transcript") => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen eventId="e1" part={part} />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const find = () =>
    tree!.root.find(
      (node) =>
        (node.type as unknown) === "TextInput" &&
        node.props.accessibilityLabel === MINUTES_PAGE_COPY.transcript.find,
    );

  it("draws a text part's lines under its title", async () => {
    state.page = ready(
      {
        kind: "lines",
        lines: [
          { kind: "point", depth: 0, text: "Gift Exchange is December 12." },
          { kind: "line", head: "Treasurer", text: "Dues are due Friday." },
        ],
      },
      "Announcements",
    );
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Announcements");
    expect(text).toContain("Gift Exchange is December 12.");
    expect(text).toContain("Treasurer: ");
    expect(text).toContain("Dues are due Friday.");
  });

  it("reads Discussion by topic", async () => {
    state.page = ready(
      {
        kind: "topics",
        topics: [
          {
            title: "Kitchen crews",
            lines: [{ kind: "point", depth: 0, text: "Three to a crew." }],
          },
        ],
      },
      "Discussion",
    );
    await draw();
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf("Kitchen crews")).toBeGreaterThan(-1);
    expect(lines.indexOf("Three to a crew.")).toBeGreaterThan(
      lines.indexOf("Kitchen crews"),
    );
  });

  it("finds in the transcript, and says when no line says it", async () => {
    state.page = ready({
      kind: "transcript",
      turns: TRANSCRIPT,
      speakers: new Map([["Elias Brandt", { userId: "u1", avatarUrl: null }]]),
    });
    await draw();
    let text = screenText(tree!);
    expect(text).toContain("Chapter · Sunday, November 29 · 3 voices");
    expect(text).toContain("Speaker 4");
    expect(text).toContain("Three or four a semester.");
    // A named member leads with a face; a voice nobody named, or one not
    // on the roster, is a plain chip.
    expect(
      tree!.root.findAllByType(Face).map((face) => face.props.name),
    ).toEqual(["Elias Brandt"]);
    expect(
      tree!.root.findAllByType(Chip).map((chip) => chip.props.label),
    ).toEqual(["Speaker 4", "Tess Vaughn"]);
    await act(async () => find().props.onChangeText("kitchen"));
    text = screenText(tree!);
    expect(text).toContain("kitchen");
    // The words found are marked, and only those.
    const marked = tree!.root
      .findAll(
        (node) =>
          (node.type as unknown) === "Text" &&
          node.props.children === "kitchen" &&
          Array.isArray(node.props.style),
      )
      .map((node) => node.props.children);
    expect(marked).toEqual(["kitchen"]);
    expect(text).not.toContain("Three or four a semester.");
    await act(async () => find().props.onChangeText("parking"));
    expect(screenText(tree!)).toContain(
      MINUTES_PAGE_COPY.transcript.noMatch("parking"),
    );
  });

  it("types the transcript's search in the bar, and a text part has none", async () => {
    const bar = () => tree!.root.findByType(Screen).props.bar as BarAsks;
    state.page = ready({
      kind: "transcript",
      turns: TRANSCRIPT,
      speakers: new Map(),
    });
    await draw();
    expect(bar().search?.placeholder).toBe(MINUTES_PAGE_COPY.transcript.find);
    // The one search on the screen is the bar's.
    expect(find().props.value).toBe("");
    await act(async () => bar().search!.onChange("kitchen"));
    expect(find().props.value).toBe("kitchen");
    expect(screenText(tree!)).not.toContain("Three or four a semester.");
    act(() => tree!.unmount());
    state.page = ready({ kind: "lines", lines: [] }, "Announcements");
    await draw();
    expect(bar().search ?? null).toBeNull();
  });

  it("lists the meeting's tasks on their own page", async () => {
    state.page = ready(
      { kind: "tasks", tasks: { status: "loading" } } as Ready["body"],
      "Tasks",
    );
    await draw("tasks");
    expect(screenText(tree!)).toContain("Tasks of m1");
  });

  const event = (attendanceAction: string | null = null) =>
    ({
      status: "ready",
      event: { id: "e1", name: "Chapter" },
      attendanceAction,
    }) as Extract<EventPage, { status: "ready" }>;

  it("draws the event's agenda, under its name", async () => {
    state.event = event();
    await draw("agenda");
    const text = screenText(tree!);
    expect(text).toContain("Agenda");
    expect(text).toContain("Chapter");
    expect(text).toContain("The agenda");
  });

  it("lists who didn't come, then who did, else everyone invited", async () => {
    state.event = event();
    state.people = {
      status: "ready",
      missed: [
        { userId: "c", name: "Name c", avatarUrl: null, status: "excused" },
      ],
      came: [
        { userId: "a", name: "Name a", avatarUrl: null, status: "here" },
        { userId: "b", name: "Name b", avatarUrl: null, status: "late" },
      ],
    };
    await draw("people");
    const lines = screenText(tree!).split("\n");
    expect(lines.indexOf(MINUTES_PAGE_COPY.people.didntCome)).toBeGreaterThan(
      -1,
    );
    expect(lines.indexOf(MINUTES_PAGE_COPY.people.didntCome)).toBeLessThan(
      lines.indexOf(MINUTES_PAGE_COPY.people.came),
    );
    expect(lines).toContain("Name b");
    act(() => tree!.unmount());
    // Attendance is hidden from this reader.
    state.people = null;
    await draw("people");
    expect(screenText(tree!)).toContain("Everyone invited");
  });

  it("marks attendance there for whoever takes it", async () => {
    state.event = event("Edit attendance");
    await draw("people");
    expect(screenText(tree!)).toContain("Marking attendance");
  });

  it("has no agenda or people for minutes with no event", async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen meetingId="m1" part="people" />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.partGone);
  });

  it("says when the part isn't there", async () => {
    state.page = { status: "gone" };
    await draw();
    expect(screenText(tree!)).toContain(MINUTES_PAGE_COPY.partGone);
  });

  it("draws a part of minutes with no event by their own id (#7809)", async () => {
    state.page = { status: "gone" };
    state.meetingPage = ready(
      {
        kind: "lines",
        lines: [{ kind: "line", head: null, text: "Retreat is in March." }],
      },
      "Announcements",
    );
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen meetingId="m1" part="announcements" />
        </FrappUi>,
      );
    });
    expect(screenText(tree!)).toContain("Retreat is in March.");
  });

  it("takes a part of minutes that have an event now on to it (#7809)", async () => {
    state.elsewhere = { id: "m1", event_id: "e1", status: "posted" };
    await act(async () => {
      tree = create(
        <FrappUi>
          <MinutesPartScreen meetingId="m1" part="transcript" />
        </FrappUi>,
      );
    });
    expect(state.replace).toHaveBeenCalledWith(
      "/minutes-part?id=e1&part=transcript",
    );
    state.elsewhere = null;
  });
});
