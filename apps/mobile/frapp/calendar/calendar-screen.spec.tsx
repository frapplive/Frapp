import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CalendarData, CalendarPicks, CalendarTask } from "@repo/hooks";
import type { RequiredEvent } from "@repo/hooks/use-activity-required-events";

// Thursday, December 3, at noon, built from local parts so the days hold
// in any time zone (`mobile-tests-tokyo` too).
const NOW = new Date(2026, 11, 3, 12, 0);
const at = (offset: number, hour: number) =>
  new Date(2026, 11, 3 + offset, hour, 0).toISOString();
const pad = (value: number) => String(value).padStart(2, "0");
const day = (offset: number) => {
  const d = new Date(2026, 11, 3 + offset, 12, 0);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

const state = vi.hoisted(() => ({
  data: null as unknown,
  opened: [] as string[],
}));

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@/frapp/chat/open-link", () => ({
  openBodyLink: (href: string) => state.opened.push(href),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
  useNow: () => NOW.getTime(),
  useCalendarData: () => state.data,
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

import { DEFAULT_CALENDAR_PICKS, readCalendarEvents } from "@repo/hooks";
import { CalendarScreen } from "@/frapp/calendar/calendar-screen";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

function event(
  id: string,
  name: string,
  offset: number,
  hour: number,
  extra = {},
) {
  return {
    id,
    name,
    location: "Chapter house",
    start_time: at(offset, hour),
    end_time: at(offset, hour + 1),
    point_value: 5,
    event_type_id: "t-chapter",
    is_mandatory: false,
    ...extra,
  };
}

function task(
  id: string,
  title: string,
  offset: number,
  taskState = "open",
): CalendarTask {
  return {
    kind: "mine",
    key: `task:${id}`,
    taskId: id,
    title,
    day: day(offset),
    dueAt: null,
    dueMinute: null,
    timeLabel: null,
    state: taskState,
    label: "To do",
    createdBy: null,
  } as CalendarTask;
}

const INVITED = new Set(["power", "required"]);
let tree: ReactTestRenderer | undefined;

function calendar(
  picks: Partial<CalendarPicks> = {},
  extra: Partial<CalendarData> = {},
): CalendarData {
  const events = readCalendarEvents([
    event("power", "Power Point Night", 1, 20),
    event("open", "Open game night", 1, 21),
    event("required", "House cleanup", 3, 14, { is_mandatory: true }),
  ]);
  return {
    picks: { ...DEFAULT_CALENDAR_PICKS, ...picks },
    setPicks: vi.fn((change: Partial<CalendarPicks>) => {
      state.data = calendar({ ...picks, ...change }, extra);
      tree?.update(
        <FrappUi>
          <CalendarScreen />
        </FrappUi>,
      );
    }),
    events,
    types: [
      { id: "t-chapter", name: "Chapter", color: "amber" },
      { id: "t-social", name: "Social", color: "sky" },
    ],
    tasks: [
      task("housing", "Submit your spring housing form", 0),
      task("old", "Return the cash box", -3, "overdue"),
    ],
    birthdays: [],
    attendance: {
      invited: (fields) =>
        events.some((e) => e.attendance === fields && INVITED.has(e.id)),
      required: (fields) => fields.is_mandatory === true,
    },
    requiredEvents: undefined,
    tasksLoading: false,
    loading: false,
    failed: false,
    retrying: false,
    retry: vi.fn(),
    ...extra,
  } as CalendarData;
}

/**
 * Calendar on the phone (#7002, #7003; R2Phones, R15Required): the same
 * days and rows as web, from `@repo/hooks/calendar-view`.
 */
describe("the phone's Calendar", () => {
  beforeEach(() => {
    state.data = calendar();
    state.opened = [];
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <CalendarScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const named = (start: string) =>
    pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.startsWith(start),
    );
  const press = async (start: string) => {
    const node = named(start);
    if (!node) throw new Error(`Nothing to press named "${start}"`);
    await act(async () => node.props.onPress());
  };

  it("opens on Schedule: Today's tasks and the overdue row, then Mine's events", async () => {
    await draw();
    const text = screenText(tree!);
    expect(text).toContain("Today");
    expect(text).toContain("1 overdue task");
    expect(text).toContain("Submit your spring housing form");
    expect(text).toContain("Power Point Night");
    expect(text).not.toContain("Open game night");
    expect(text).toContain("Required");
  });

  it("opens an event's page", async () => {
    await draw();
    await press("Power Point Night");
    expect(state.opened).toHaveLength(1);
    expect(state.opened[0]).toContain("power");
  });

  it("goes to Tasks from the overdue row", async () => {
    await draw();
    await press("1 overdue task");
    expect(screenText(tree!)).toContain("Tasks shows here soon");
  });

  it("shows the whole chapter and Required from the filter sheet", async () => {
    await draw();
    await press("Filter");
    expect(screenText(tree!)).toContain("Shown on Calendar");
    await press("Whole chapter");
    expect(screenText(tree!)).toContain("Open game night");
  });

  it("lists the semester's required events with how each went, and the chip clears it", async () => {
    state.data = calendar(
      { required: true },
      {
        requiredEvents: [
          {
            event: event("a", "Chapter a", -4, 18),
            status: "ABSENT",
            marked_by: null,
            excuse_pending: false,
          } as unknown as RequiredEvent,
        ],
      },
    );
    await draw();
    expect(screenText(tree!)).toContain("Earlier this semester");
    expect(named("Missed")).toBeDefined();
    expect(screenText(tree!)).not.toContain("overdue");
    await press("Clear Required");
    expect(screenText(tree!)).toContain("1 overdue task");
  });

  it("draws Month's dots and lists the chosen day under them", async () => {
    await draw();
    await press("Month");
    expect(screenText(tree!)).toContain("December");
    const tomorrow = pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.includes(
        "Power Point Night",
      ),
    );
    expect(tomorrow).toBeDefined();
    await act(async () => tomorrow!.props.onPress());
    expect(screenText(tree!)).toContain("Power Point Night");
    await press("Next month");
    expect(screenText(tree!)).toContain("January");
  });

  it("lists under Month's dots only what Required shows", async () => {
    state.data = calendar({ required: true });
    await draw();
    await press("Month");
    const tomorrow = pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.includes(
        "Power Point Night",
      ),
    );
    // Power Point Night isn't required, so its day has no dot to name it.
    expect(tomorrow).toBeUndefined();
    const required = pressables().find((node) =>
      (node.props.accessibilityLabel as string | undefined)?.includes(
        "House cleanup",
      ),
    );
    await act(async () => required!.props.onPress());
    const text = screenText(tree!);
    expect(text).toContain("House cleanup");
    expect(text).not.toContain("Submit your spring housing form");
  });

  it("names a day's birthday aloud on Month", async () => {
    state.data = calendar(
      {},
      {
        birthdays: [
          {
            kind: "birthdays",
            key: "b1",
            title: "Jordan Ellis",
            userId: "u1",
            day: day(5),
          },
        ],
      },
    );
    await draw();
    await press("Month");
    expect(
      pressables().some((node) =>
        (node.props.accessibilityLabel as string | undefined)?.endsWith(
          ": Jordan Ellis's birthday",
        ),
      ),
    ).toBe(true);
  });

  it("says the calendar couldn't load", async () => {
    state.data = calendar({}, { failed: true });
    await draw();
    expect(screenText(tree!)).toContain("The calendar couldn't load.");
  });
});
