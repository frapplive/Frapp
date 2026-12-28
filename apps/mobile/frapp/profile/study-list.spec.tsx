import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";

/**
 * Your Hours page on Study (#8758): what you owe or have done, the solo
 * timer with the server's time on it, the next sessions, and this
 * semester's, with your own time yours to take off. The reads and writes
 * are stood in for; everything between them and the screen runs.
 */
const state = vi.hoisted(() => ({
  permissions: [] as string[],
  workflows: undefined as undefined,
  entries: [] as Record<string, unknown>[],
  create: vi.fn(),
  remove: vi.fn(),
  proofUrl: vi.fn(),
  study: {} as Record<string, unknown>,
  standingComing: false,
  mine: undefined as Record<string, unknown> | undefined,
  mineFailed: false,
  refetch: vi.fn(),
  refresh: vi.fn(),
  next: [] as Record<string, unknown>[],
  nextComing: false,
  start: vi.fn(),
  stop: vi.fn(),
  takeOff: vi.fn(),
  hold: null as string | null,
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("@repo/hooks/chapter-gates", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/chapter-gates")>()),
  useChatOnly: () => false,
  useReadOnlyNotice: () => null,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/frapp/chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
}));
vi.mock("@/frapp/profile/log-hours-sheet", () => ({
  useLogHoursSheet: () => ({ open: vi.fn(), sheet: null }),
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  ...(await import("@repo/hooks/profile-records-fixtures")).profileRecordsMocks(
    state,
    () => "u-maya",
  ),
  useChapterAccent: () => null,
  useActivityStanding: () =>
    state.standingComing
      ? { data: undefined, failureCount: 0, fetchStatus: "fetching" }
      : {
          data: {
            points: null,
            service: null,
            study: state.study,
            unavailable: [],
          },
        },
}));
vi.mock("@repo/hooks/use-study-hours", async (importOriginal) => {
  const write = (mutate: (...args: never[]) => unknown) => () => ({
    mutate,
    isPending: false,
  });
  return {
    ...(await importOriginal<object>()),
    useMyStudyHours: () => ({
      data: state.mine,
      isError: state.mineFailed,
      isFetching: false,
      error: new TypeError("Failed to fetch"),
      refetch: state.refetch,
    }),
    useRefreshStudyHours: () => state.refresh,
    useNextStudySessions: () => ({
      sessions: state.next,
      coming: state.nextComing,
    }),
    useStartStudyTimer: write(state.start),
    useStopStudyTimer: write(state.stop),
    useRemoveStudySession: write(state.takeOff),
  };
});

import { useRouter } from "expo-router";
import { HoursPage } from "@/frapp/profile/hours-page";
import { FrappUi } from "@/frapp/ui/provider";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/** Wednesday, January 20, 2027, 7:57:10 PM. */
const NOW = new Date(2027, 0, 20, 19, 57, 10);
const at = (day: number, hour: number, minute = 0) =>
  new Date(2027, 0, day, hour, minute).toISOString();

const ALONE = {
  kind: "alone",
  id: "alone-1",
  event_id: null,
  name: null,
  location: null,
  starts_at: at(19, 16, 10),
  ends_at: at(19, 17, 2),
  minutes: 52,
  marked_by_name: null,
  removable: true,
};
const HOSTED = {
  kind: "hosted",
  id: "hosted-1",
  event_id: "event-1",
  name: "Study session",
  location: "Main library",
  starts_at: at(18, 20),
  ends_at: at(18, 21),
  minutes: 60,
  marked_by_name: "Luke Anders",
  removable: false,
};
const MINE = {
  week_start: "2027-01-17",
  week_minutes: 112,
  semester_minutes: 112,
  owed: null,
  can_start: true,
  running: null as { id: string; started_at: string } | null,
  sessions: [ALONE, HOSTED],
};
const OWES_THREE = {
  minutes: 112,
  semester_minutes: 112,
  owed: { kind: "weekly", minutes: 180, due_on: null, done_minutes: 112 },
};
const OWES_NOTHING = { minutes: 60, semester_minutes: 390, owed: null };

describe("your Hours page on Study", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press, longPress } = pressByLabel(() => tree!);
  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <HoursPage view="study" onView={vi.fn()} onBack={() => {}} />
        </FrappUi>,
      );
    });
  };
  const said = () => screenText(tree!);
  const spoken = (label: string) =>
    tree!.root.findAll((node) => node.props.accessibilityLabel === label);

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    vi.clearAllMocks();
    state.study = OWES_THREE;
    state.standingComing = false;
    state.mine = MINE;
    state.mineFailed = false;
    state.next = [];
    state.nextComing = false;
    state.hold = null;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
    vi.useRealTimers();
  });

  it("leads with how much of what you owe is done", async () => {
    await draw();
    expect(spoken("1.8 of 3 study hours this week").length).toBeGreaterThan(0);
  });

  it("draws nothing under the two numbers until they are here, so nothing moves", async () => {
    state.standingComing = true;
    await draw();
    expect(spoken("Loading your hours")).not.toHaveLength(0);
    expect(said()).not.toContain("This semester");
  });

  it("waits for the next sessions too, which stand over what's drawn", async () => {
    state.nextComing = true;
    await draw();
    expect(said()).not.toContain("This semester");
    act(() => tree!.unmount());
    state.nextComing = false;
    await draw();
    expect(said()).toContain("This semester");
  });

  it("owing nothing, leads with this semester's and names no target", async () => {
    state.study = OWES_NOTHING;
    await draw();
    expect(spoken("6.5 study hours this semester").length).toBeGreaterThan(0);
    expect(said()).not.toContain(" of ");
  });

  it("lists this semester's: what it was, the day and how long", async () => {
    await draw();
    const shown = said();
    expect(shown).toContain("Your own time");
    expect(shown).toContain("Jan\n19\nYour own time");
    expect(shown).toContain("52 minutes");
    expect(shown).toContain("Main library");
    expect(shown).toContain("1 hour");
    await press("Main library, Monday, January 18, 1 hour");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith(
      expect.stringContaining("event-1"),
    );
  });

  it("opens a coming session from Next sessions, and has no heading over none", async () => {
    await draw();
    expect(said()).not.toContain("Next sessions");
    act(() => tree!.unmount());
    state.next = [
      {
        id: "event-9",
        when: "Thursday · 8:00 PM",
        place: "Main library",
        day: { date: "21", month: "Jan" },
        color: "teal",
      },
    ];
    await draw();
    expect(said()).toContain("Next sessions");
    await press("Main library, Thursday · 8:00 PM");
    expect(vi.mocked(useRouter().push)).toHaveBeenCalledWith(
      expect.stringContaining("event-9"),
    );
  });

  describe("studying on your own", () => {
    it("starts the timer from one press", async () => {
      await draw();
      expect(said()).toContain("Study on your own");
      await press("Start");
      expect(state.start).toHaveBeenCalledTimes(1);
    });

    it("keeps Start grey while it can't be sent, and says why", async () => {
      state.hold = "You're offline";
      await draw();
      const [start] = find(/^Start/);
      expect(start!.props.accessibilityState.disabled).toBe(true);
      await press(/^Start/);
      expect(state.start).not.toHaveBeenCalled();
    });

    it("says a start that failed, and offers it again", async () => {
      state.start.mockImplementation(
        (_: unknown, { onError }: { onError: (error: unknown) => void }) =>
          onError(new TypeError("Failed to fetch")),
      );
      await draw();
      await press("Start");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: expect.stringContaining("The timer didn't start."),
        }),
      );
    });

    it("offers alumni no Start, and still their sessions", async () => {
      state.mine = { ...MINE, can_start: false };
      await draw();
      expect(find("Start")).toHaveLength(0);
      expect(said()).not.toContain("Study on your own");
      expect(said()).toContain("This semester");
    });

    it("shows a running timer from the server's start, ticking, over the list", async () => {
      state.mine = {
        ...MINE,
        running: { id: "run-1", started_at: at(20, 19, 15) },
      };
      await draw();
      expect(said()).toContain("0:42:10");
      expect(said()).toMatch(/Since 7:15\sPM/);
      expect(find("Start")).toHaveLength(0);
      expect(said()).toContain("Your own time");
      act(() => void vi.advanceTimersByTime(2000));
      expect(said()).toContain("0:42:12");
    });

    it("stops it, even offline-held, and says what it came to", async () => {
      state.hold = "You're offline";
      state.mine = {
        ...MINE,
        running: { id: "run-1", started_at: at(20, 19, 15) },
      };
      state.stop.mockImplementation(
        (
          _: unknown,
          { onSuccess }: { onSuccess: (session: unknown) => void },
        ) => onSuccess({ total_foreground_minutes: 42 }),
      );
      await draw();
      await press("Stop");
      expect(state.stop).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "42 minutes added" }),
      );
    });

    it("reads again when it reaches three hours, where the server stops it", async () => {
      state.mine = {
        ...MINE,
        running: { id: "run-1", started_at: at(20, 16, 58) },
      };
      await draw();
      expect(state.refresh).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(60_000));
      expect(said()).toContain("3:00:00");
      expect(state.refresh).toHaveBeenCalledTimes(1);
    });
  });

  describe("taking your own time off", () => {
    it("asks first, then takes it off", async () => {
      await draw();
      await press("More for Your own time");
      await press("Take off these 52 minutes");
      expect(said()).toContain("Take off these 52 minutes?");
      expect(state.takeOff).not.toHaveBeenCalled();
      await press("Take off");
      expect(state.takeOff).toHaveBeenCalledWith("alone-1", expect.anything());
    });

    it("keeps it on Cancel", async () => {
      await draw();
      await longPress("Your own time, Tuesday, January 19, 52 minutes");
      await press("Take off these 52 minutes");
      await press("Cancel");
      expect(said()).not.toContain("They stop counting.");
      expect(state.takeOff).not.toHaveBeenCalled();
    });

    it("offers none on a host's mark", async () => {
      await draw();
      expect(find("More for Main library")).toHaveLength(0);
    });

    it("offers none on time that earned points under the old timer", async () => {
      state.mine = { ...MINE, sessions: [{ ...ALONE, removable: false }] };
      await draw();
      expect(said()).toContain("Your own time");
      expect(find("More for Your own time")).toHaveLength(0);
    });
  });

  it("says nothing yet, still loading, and a read that failed", async () => {
    state.mine = { ...MINE, sessions: [] };
    await draw();
    expect(said()).toContain(EMPTY_PLACES.study.line);
    // The timer is there for a first session.
    expect(find("Start").length).toBeGreaterThan(0);
    act(() => tree!.unmount());

    state.mine = undefined;
    await draw();
    expect(said()).not.toContain(EMPTY_PLACES.study.line);
    expect(spoken("Loading study hours").length).toBeGreaterThan(0);
    expect(find("Start")).toHaveLength(0);
    act(() => tree!.unmount());

    state.mineFailed = true;
    await draw();
    expect(said()).toContain("Study hours didn't load");
    await press("Try again");
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });
});
