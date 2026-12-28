import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eventWebHref, EMPTY_PLACES } from "@repo/validation";

/**
 * Your Hours page's Study list (#8758): the solo timer with the server's time
 * on it, the next sessions a host marks you at, and this semester's, with
 * your own time yours to take off. Only the reads and writes are stood in
 * for: what the page holds and says is `useMyStudyPage`'s, as in the app.
 */
const state = vi.hoisted(() => ({
  mine: undefined as Record<string, unknown> | undefined,
  failed: false,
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

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("../chat/chapter-modules", () => ({
  usePaidWriteHold: () => ({ hold: state.hold, loading: false }),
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
      isError: state.failed,
      isFetching: false,
      error: new TypeError("Failed to fetch"),
      refetch: state.refetch,
    }),
    useNextStudySessions: () => ({
      sessions: state.next,
      coming: state.nextComing,
    }),
    useRefreshStudyHours: () => state.refresh,
    useStartStudyTimer: write(state.start),
    useStopStudyTimer: write(state.stop),
    useRemoveStudySession: write(state.takeOff),
  };
});

import { useMyStudyPage } from "@repo/hooks/study-hours-page";
import { tellAs } from "@repo/ui/web/toast";
import { StudyList } from "./study-list";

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
const RUNNING = { id: "timer-1", started_at: at(20, 19, 15) };

const tell = tellAs("study-list.spec: line");
function Study() {
  return <StudyList page={useMyStudyPage({ tell })} />;
}

/** What a write's caller hears back: its answer, or a failure. */
type Heard = {
  onSuccess?: (answer?: unknown) => void;
  onError?: (error: unknown) => void;
  onSettled?: () => void;
};
const answers = (answer?: unknown) => (_: unknown, on: Heard) => {
  on.onSuccess?.(answer);
  on.onSettled?.();
};
const fails = (_: unknown, on: Heard) => {
  on.onError?.(new TypeError("Failed to fetch"));
  on.onSettled?.();
};

const user = () =>
  userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
const press = (name: string | RegExp) =>
  user().click(screen.getByRole("button", { name }));

describe("your Study list", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, shouldAdvanceTime: true });
    state.mine = { can_start: true, running: null, sessions: [ALONE, HOSTED] };
    state.failed = false;
    state.next = [];
    state.nextComing = false;
    state.hold = null;
    for (const mock of [state.start, state.stop, state.takeOff]) {
      mock.mockReset().mockImplementation(answers());
    }
    state.refetch.mockReset();
    state.refresh.mockReset();
    toast.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  describe("the timer", () => {
    it("starts on one press, asking for nothing", async () => {
      render(<Study />);
      expect(screen.getByText("Study on your own")).toBeInTheDocument();
      expect(screen.queryByRole("timer")).toBeNull();
      await press("Start");
      expect(state.start).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(toast).not.toHaveBeenCalled();
    });

    it("says why it didn't start, and tries again from there", async () => {
      state.start.mockImplementation(fails);
      render(<Study />);
      await press("Start");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "The timer didn't start. No connection.",
        }),
      );
      const [{ retry }] = toast.mock.calls.at(-1)! as [{ retry: () => void }];
      act(() => retry());
      expect(state.start).toHaveBeenCalledTimes(2);
    });

    it("can't be started while the chapter's writes are held", async () => {
      state.hold = "You're offline";
      render(<Study />);
      expect(screen.getByRole("button", { name: "Start" })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
      await press("Start");
      expect(state.start).not.toHaveBeenCalled();
    });

    it("counts from when the server started it, by the second", async () => {
      state.mine = { can_start: true, running: RUNNING, sessions: [] };
      render(<Study />);
      expect(screen.getByText("0:42:10")).toBeInTheDocument();
      expect(screen.getByText("Since 7:15 PM")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
      act(() => vi.advanceTimersByTime(5_000));
      expect(screen.getByRole("timer")).toHaveTextContent("0:42:15");
    });

    it("stops counting at 3 hours, where the server stops it, and reads again", () => {
      state.mine = {
        can_start: true,
        running: { id: "timer-1", started_at: at(20, 16, 57) },
        sessions: [],
      };
      vi.setSystemTime(new Date(2027, 0, 20, 19, 56, 58));
      render(<Study />);
      expect(screen.getByText("2:59:58")).toBeInTheDocument();
      expect(state.refresh).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(10_000));
      expect(screen.getByRole("timer")).toHaveTextContent("3:00:00");
      expect(state.refresh).toHaveBeenCalledTimes(1);
    });

    it("says what Stop added", async () => {
      state.mine = { can_start: true, running: RUNNING, sessions: [] };
      state.stop.mockImplementation(answers({ total_foreground_minutes: 42 }));
      render(<Study />);
      await press("Stop");
      expect(state.stop).toHaveBeenCalledTimes(1);
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "42 minutes added" }),
      );
    });

    it("says nothing was added when it ran under a minute", async () => {
      state.mine = { can_start: true, running: RUNNING, sessions: [] };
      state.stop.mockImplementation(answers({ total_foreground_minutes: 0 }));
      render(<Study />);
      await press("Stop");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Under a minute, so nothing was added",
        }),
      );
    });

    it("can be stopped while the chapter's writes are held", async () => {
      state.mine = { can_start: true, running: RUNNING, sessions: [] };
      state.hold = "Your chapter's plan ended";
      render(<Study />);
      await press("Stop");
      expect(state.stop).toHaveBeenCalledTimes(1);
    });
  });

  it("opens each of the next sessions on its event", () => {
    state.next = [
      {
        id: "event-9",
        when: "Tomorrow · 8:00 PM",
        place: "Room 204",
        day: { date: "20", month: "Jan" },
        color: "coral",
      },
    ];
    render(<Study />);
    const next = within(screen.getByRole("list", { name: "Next sessions" }));
    expect(next.getByText("Tomorrow · 8:00 PM")).toBeInTheDocument();
    expect(next.getByRole("link", { name: "Room 204" })).toHaveAttribute(
      "href",
      eventWebHref("event-9"),
    );
  });

  it("leaves Next sessions out when nothing is coming", () => {
    render(<Study />);
    expect(screen.queryByText("Next sessions")).toBeNull();
  });

  it("waits for the next sessions too, which stand over what's drawn", () => {
    state.nextComing = true;
    render(<Study />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByText("This semester")).toBeNull();
  });

  describe("this semester's", () => {
    it("says the day of your own time, which only the eye gets from its tile", () => {
      render(<Study />);
      const list = within(screen.getByRole("list", { name: "This semester" }));
      expect(
        list.getByText("Your own time, Tuesday, January 19, 52 minutes"),
      ).toBeInTheDocument();
    });

    it("opens a hosted one on its event, with nothing to take off", () => {
      render(<Study />);
      const list = within(screen.getByRole("list", { name: "This semester" }));
      expect(
        list.getByRole("link", {
          name: "Main library, Monday, January 18, 1 hour",
        }),
      ).toHaveAttribute("href", eventWebHref("event-1"));
      // The one menu here is your own time's.
      expect(
        list
          .getAllByRole("button")
          .map((button) => button.getAttribute("aria-label")),
      ).toEqual(["More for Your own time"]);
    });

    it("takes your own time off, once you've said so", async () => {
      render(<Study />);
      await press("More for Your own time");
      await user().click(
        screen.getByRole("menuitem", { name: "Take off these 52 minutes" }),
      );
      const ask = screen.getByRole("dialog", {
        name: "Take off these 52 minutes?",
      });
      expect(state.takeOff).not.toHaveBeenCalled();
      await user().click(within(ask).getByRole("button", { name: "Take off" }));
      expect(state.takeOff).toHaveBeenCalledWith("alone-1", expect.anything());
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ line: "Hours taken off" }),
      );
    });

    it("offers nothing on time that earned points under the old timer", () => {
      state.mine = {
        can_start: true,
        running: null,
        sessions: [{ ...ALONE, removable: false }],
      };
      render(<Study />);
      expect(screen.getByText("Your own time")).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "More for Your own time" }),
      ).toBeNull();
    });

    it("keeps it when you cancel, and says when it couldn't be taken off", async () => {
      state.takeOff.mockImplementation(fails);
      render(<Study />);
      const ask = async () => {
        await press("More for Your own time");
        await user().click(screen.getByRole("menuitem", { name: /^Take off/ }));
      };
      await ask();
      await press("Cancel");
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(state.takeOff).not.toHaveBeenCalled();
      await ask();
      await press("Take off");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Those hours weren't taken off. No connection.",
        }),
      );
    });

    it("says there are none yet, with the timer still there", () => {
      state.mine = { can_start: true, running: null, sessions: [] };
      render(<Study />);
      expect(screen.getByText(EMPTY_PLACES.study.line)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Start" })).toBeInTheDocument();
    });
  });

  // The server refuses them: alumni keep no study hours.
  it("offers alumni no timer, and still lets one that was running stop", () => {
    state.mine = { can_start: false, running: null, sessions: [HOSTED] };
    const { unmount } = render(<Study />);
    expect(screen.queryByText("Study on your own")).toBeNull();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    unmount();
    state.mine = { can_start: false, running: RUNNING, sessions: [] };
    render(<Study />);
    expect(screen.getByRole("button", { name: "Stop" })).toBeInTheDocument();
  });

  it("offers Try again when the read fails, and no timer it can't know about", async () => {
    state.mine = undefined;
    state.failed = true;
    render(<Study />);
    expect(screen.getByText("Study hours didn't load")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start" })).toBeNull();
    await press("Try again");
    expect(state.refetch).toHaveBeenCalledTimes(1);
  });
});
