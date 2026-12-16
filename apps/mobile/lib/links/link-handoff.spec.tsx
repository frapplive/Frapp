import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  activityHandoff,
  calendarDayHandoff,
  documentsHandoff,
  taskHandoff,
} from "./link-arrival";
import {
  minutesHandoff,
  useLinkHandoff,
  useMinutesLinkHandoff,
  useTaskLinkHandoff,
} from "./link-handoff";

/**
 * A task push or link from outside the app (#7461, 3A10): with the switch
 * on, it opens the new task screen once the task reads in the active
 * chapter; with the switch off, or from inside the app, today's screen.
 */

type Read = {
  data?: unknown;
  isPending: boolean;
  isError?: boolean;
  fetchStatus?: string;
};

const world = vi.hoisted(() => ({
  preview: { isPending: false } as Read,
  task: { isPending: false } as Read,
  meeting: { isPending: false } as Read,
  meetingIds: [] as (string | null)[],
  taskIds: [] as string[],
  replaced: [] as string[],
  held: [] as boolean[],
}));

vi.mock("expo-router", () => ({
  useRouter: () => ({ replace: (path: string) => world.replaced.push(path) }),
}));
vi.mock("@/lib/launch/launch-gate", () => ({
  useLaunchHold: (hold: boolean) => world.held.push(hold),
}));
vi.mock("@repo/hooks", async () => {
  const { newFrappHandoff } = await import("@repo/hooks/new-frapp-preview");
  const { minutesOpening } = await import("@repo/hooks/resources-minutes");
  return {
    newFrappHandoff,
    minutesOpening,
    useMeeting: (id: string | null) => {
      world.meetingIds.push(id);
      return id ? world.meeting : { isPending: true, fetchStatus: "idle" };
    },
    useNewFrappPreview: () => world.preview,
    useEvent: () => ({ isPending: false }),
    useTask: (id: string) => {
      world.taskIds.push(id);
      return id ? world.task : { isPending: false };
    },
  };
});

const ON = { isPending: false, data: { allowed: true, on: true } };
const OFF = { isPending: false, data: { allowed: true, on: false } };

function TaskRoute({ byLink, id }: { byLink: boolean; id: string }) {
  return useTaskLinkHandoff(taskHandoff(id), byLink) ? null : "today";
}

function render(node: React.ReactElement) {
  let tree: ReturnType<typeof create> | undefined;
  act(() => {
    tree = create(node);
  });
  return tree!.toJSON();
}

beforeEach(() => {
  world.preview = { isPending: false };
  world.task = { isPending: false };
  world.meeting = { isPending: false };
  world.meetingIds = [];
  world.taskIds = [];
  world.replaced = [];
  world.held = [];
});

describe("a task push or link from outside the app", () => {
  it("opens the new task screen with the switch on", () => {
    world.preview = ON;
    world.task = { isPending: false, data: { id: "t1" } };
    expect(render(<TaskRoute byLink id="t1" />)).toBeNull();
    expect(world.taskIds).toContain("t1");
    expect(world.replaced).toEqual(["/x/task?id=t1"]);
  });

  it("holds while the task is read, drawing nothing", () => {
    world.preview = ON;
    world.task = { isPending: true };
    expect(render(<TaskRoute byLink id="t1" />)).toBeNull();
    expect(world.held).toContain(true);
    expect(world.replaced).toEqual([]);
  });

  it("keeps today's screen for a task that doesn't read here", () => {
    world.preview = ON;
    world.task = { isPending: false, isError: true };
    expect(render(<TaskRoute byLink id="t1" />)).toBe("today");
    expect(world.replaced).toEqual([]);
  });

  it("keeps today's screen with the switch off", () => {
    world.preview = OFF;
    expect(render(<TaskRoute byLink id="t1" />)).toBe("today");
    expect(world.taskIds.every((id) => id === "")).toBe(true);
    expect(world.replaced).toEqual([]);
  });

  it("keeps today's screen from inside the app, the switch on or not", () => {
    world.preview = ON;
    world.task = { isPending: false, data: { id: "t1" } };
    expect(render(<TaskRoute byLink={false} id="t1" />)).toBe("today");
    expect(world.replaced).toEqual([]);
  });

  it("opens Activity's review on the task screen, and bare Activity on Tasks", () => {
    world.preview = ON;
    world.task = { isPending: false, data: { id: "t2" } };
    function Activity({ review }: { review?: string }) {
      return useTaskLinkHandoff(activityHandoff({ review }), true)
        ? null
        : "today";
    }
    render(<Activity review="t2" />);
    render(<Activity />);
    expect(world.replaced).toEqual(["/x/task?id=t2", "/x/calendar?view=tasks"]);
  });
});

describe("a day's link from outside the app", () => {
  function Day({ day }: { day: string }) {
    return useLinkHandoff(calendarDayHandoff(day), true) ? null : "today";
  }

  it("opens Calendar on the day with the switch on, with nothing to read", () => {
    world.preview = ON;
    expect(render(<Day day="2026-12-03" />)).toBeNull();
    expect(world.replaced).toEqual(["/x/calendar?day=2026-12-03"]);
  });

  it("keeps today's day with the switch off", () => {
    world.preview = OFF;
    expect(render(<Day day="2026-12-03" />)).toBe("today");
  });
});

function MinutesRoute({
  byLink,
  id,
  screen = "minutes",
}: {
  byLink: boolean;
  id: string | null;
  screen?: "minutes" | "transcript";
}) {
  return useMinutesLinkHandoff(id, screen, byLink) ? null : "today";
}

describe("minutes pushed or linked from outside the app (3B12, #7290)", () => {
  it("works out where minutes open from the minutes themselves", () => {
    const posted = { event_id: "e1", status: "posted" as const };
    expect(minutesHandoff("m1", "minutes", posted)?.path).toBe(
      "/x/event?id=e1",
    );
    expect(minutesHandoff("m1", "transcript", posted)?.path).toBe(
      "/x/minutes-part?id=e1&part=transcript",
    );
    const draft = { event_id: "e1", status: "draft" as const };
    expect(minutesHandoff("m1", "minutes", draft)?.path).toBe(
      "/x/minutes?id=m1",
    );
    expect(minutesHandoff("m1", "transcript", draft)?.path).toBe(
      "/x/minutes?id=m1",
    );
    // Posted with no event: their own screen, the transcript over it (#7809).
    const noEvent = { event_id: null, status: "posted" as const };
    expect(minutesHandoff("m1", "minutes", noEvent)?.path).toBe(
      "/x/meeting?id=m1",
    );
    expect(minutesHandoff("m1", "transcript", noEvent)?.path).toBe(
      "/x/minutes-part?meeting=m1&part=transcript",
    );
  });

  it("holds while the minutes are read, then opens their meeting", () => {
    world.preview = ON;
    world.meeting = { isPending: true, fetchStatus: "fetching" };
    expect(render(<MinutesRoute byLink id="m1" />)).toBeNull();
    expect(world.held).toContain(true);
    expect(world.replaced).toEqual([]);
    world.meeting = {
      isPending: false,
      data: { event_id: "e1", status: "posted" },
    };
    expect(
      render(<MinutesRoute byLink id="m1" screen="transcript" />),
    ).toBeNull();
    expect(world.meetingIds).toContain("m1");
    expect(world.replaced).toEqual(["/x/minutes-part?id=e1&part=transcript"]);
  });

  it("keeps today's screen for minutes that don't read here", () => {
    world.preview = ON;
    world.meeting = { isPending: false, isError: true };
    expect(render(<MinutesRoute byLink id="m1" />)).toBe("today");
    expect(world.replaced).toEqual([]);
  });

  it("keeps today's screen with the switch off, or from inside the app", () => {
    world.preview = OFF;
    expect(render(<MinutesRoute byLink id="m1" />)).toBe("today");
    world.preview = ON;
    expect(render(<MinutesRoute byLink={false} id="m1" />)).toBe("today");
    expect(render(<MinutesRoute byLink id={null} />)).toBe("today");
    expect(world.meetingIds.filter(Boolean)).toEqual([]);
    expect(world.replaced).toEqual([]);
  });
});

// Resources' old routes (3C13, #7305): today's Documents, bare or on its
// Minutes view, from outside the app.
describe("a Documents or Minutes link from outside the app", () => {
  function Documents({ type, byLink = true }: { type?: string; byLink?: boolean }) {
    return useLinkHandoff(documentsHandoff(type), byLink) ? null : "today";
  }

  it("opens the new Resources' Minutes with the switch on, with nothing to read", () => {
    world.preview = ON;
    expect(render(<Documents type="minutes" />)).toBeNull();
    expect(render(<Documents />)).toBeNull();
    expect(world.replaced).toEqual([
      "/x/resources?type=minutes",
      "/x/resources",
    ]);
  });

  it("keeps today's Documents with the switch off, or from inside the app", () => {
    world.preview = OFF;
    expect(render(<Documents type="minutes" />)).toBe("today");
    world.preview = ON;
    expect(render(<Documents type="minutes" byLink={false} />)).toBe("today");
    expect(world.replaced).toEqual([]);
  });

  it("holds, drawing nothing, while the switch is read", () => {
    world.preview = { isPending: true };
    expect(render(<Documents type="minutes" />)).toBeNull();
    expect(world.held).toContain(true);
    expect(world.replaced).toEqual([]);
  });
});
