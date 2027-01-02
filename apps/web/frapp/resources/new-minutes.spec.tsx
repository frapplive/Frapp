import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NEW_MINUTES_WORDS } from "@repo/hooks/new-minutes";
import { MinutesStartError } from "@repo/hooks/start-minutes";
import { NewMinutesRecord } from "./new-minutes";

/**
 * New minutes over Resources' Minutes folder (#7713): the recent meetings
 * newest first as tickets, the likely one picked, Write minutes starting
 * them (`useStartMinutes`) and opening the one-page editor, No meeting yet
 * starting some with none, a meeting with minutes opening them, a start
 * someone beat marking its ticket.
 */

// Built from local parts so the days hold in any time zone.
const NOW = new Date(2026, 11, 8, 12, 0);
const at = (day: number, hour: number) =>
  new Date(2026, 11, day, hour).toISOString();

const state = vi.hoisted(() => ({
  events: undefined as unknown,
  meetings: undefined as unknown,
  failed: false,
  start: vi.fn(),
  replace: vi.fn(),
  refetchMeetings: vi.fn(),
}));

/** The width the header is measured at; `null` is jsdom's, unmeasured. */
const width = vi.hoisted(() => ({ current: null as number | null }));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: width.current }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: state.replace }),
}));

vi.mock("../shell/use-shell-access", () => ({
  useShellAccess: () => ({
    access: { permissions: ["meetings:record"], enabledModules: {} },
    places: new Set(),
  }),
}));

// At the modules' own paths, so `@repo/hooks/new-minutes`' reads are these.
vi.mock("@repo/hooks/use-events", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-events")>()),
  useEvents: () => ({
    data: state.failed ? undefined : state.events,
    isError: state.failed,
    error: state.failed ? new Error("down") : null,
    isFetching: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@repo/hooks/use-event-types", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-event-types")>()),
  useEventTypeColours: () => ({ colourOf: () => "sky", settled: true }),
}));
vi.mock("@repo/hooks/use-meetings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-meetings")>()),
  useMeetings: () => ({
    data: state.meetings,
    isError: false,
    error: null,
    isFetching: false,
    refetch: state.refetchMeetings,
  }),
}));
vi.mock("@repo/hooks/start-minutes", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/start-minutes")>()),
  useStartMinutes: () => ({ start: state.start, isPending: false }),
}));

function event(id: string, name: string, day: number, over: object = {}) {
  return {
    id,
    name,
    start_time: at(day, 19),
    end_time: at(day, 20),
    all_day: false,
    time_tbd: false,
    ...over,
  };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  width.current = null;
  state.failed = false;
  state.start.mockReset();
  state.replace.mockReset();
  state.refetchMeetings.mockReset();
  state.events = [
    event("e-chapter", "Chapter meeting", 7),
    event("e-exec", "Exec meeting", 6),
    event("e-cal", "Formal", 5, { calendar_only: true }),
    // Long past the list's reach.
    {
      ...event("e-old", "Spring retreat", 1),
      start_time: "2026-01-01T19:00:00Z",
    },
  ];
  state.meetings = [];
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const radios = () =>
  within(
    screen.getByRole("radiogroup", { name: "Which meeting?" }),
  ).getAllByRole("radio");

const noMeeting = () =>
  screen.getByRole("button", { name: NEW_MINUTES_WORDS.noMeeting });

describe("NewMinutesRecord", () => {
  it("lists the recent meetings, newest first, the likely one picked, and No meeting yet under them", () => {
    render(<NewMinutesRecord />);
    expect(
      radios().map((radio) => [
        radio.getAttribute("aria-label")?.split(",")[0],
        radio.getAttribute("aria-checked"),
      ]),
    ).toEqual([
      ["Chapter meeting", "true"],
      ["Exec meeting", "false"],
    ]);
    expect(noMeeting()).toBeInTheDocument();
  });

  it("draws Write minutes as its pencil on a phone's window, so its own name is read whole", () => {
    width.current = 268;
    render(<NewMinutesRecord />);
    expect(
      screen.getByRole("button", { name: NEW_MINUTES_WORDS.write }),
    ).toHaveClass("ui-button-frame--size-folded");
    cleanup();
    width.current = 700;
    render(<NewMinutesRecord />);
    expect(
      screen.getByRole("button", { name: NEW_MINUTES_WORDS.write }),
    ).not.toHaveClass("ui-button-frame--size-folded");
  });

  it("starts minutes on the picked meeting and opens the one-page editor", async () => {
    state.start.mockResolvedValue({
      id: "m-new",
      eventName: "Exec meeting",
      existing: false,
    });
    render(<NewMinutesRecord />);
    await userEvent.click(screen.getByRole("radio", { name: /^Exec meeting/ }));
    await userEvent.click(
      screen.getByRole("button", { name: "Write minutes" }),
    );
    expect(state.start).toHaveBeenCalledWith({
      kind: "event",
      event: { id: "e-exec", name: "Exec meeting" },
    });
    expect(state.replace).toHaveBeenCalledWith("/events?minutes=m-new");
  });

  it("starts minutes with no meeting at once from its row, whatever is picked", async () => {
    state.start.mockResolvedValue({
      id: "m-none",
      eventName: "Minutes",
      existing: false,
    });
    render(<NewMinutesRecord />);
    await userEvent.click(noMeeting());
    expect(state.start).toHaveBeenCalledWith({ kind: "none" });
    expect(state.replace).toHaveBeenCalledWith("/events?minutes=m-none");
  });

  it("opens the minutes meetings already have, with none left to pick", async () => {
    state.meetings = [
      { id: "m-1", event_id: "e-chapter", status: "draft" },
      { id: "m-2", event_id: "e-exec", status: "posted" },
    ];
    render(<NewMinutesRecord />);
    expect(screen.queryByRole("radio")).toBeNull();
    // Nothing is picked, so Write minutes waits.
    await userEvent.click(
      screen.getByRole("button", { name: "Write minutes" }),
    );
    expect(state.start).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", {
        name: NEW_MINUTES_WORDS.openLabel("Chapter meeting"),
      }),
    );
    expect(state.replace).toHaveBeenCalledWith("/events?minutes=m-1");
    expect(state.start).not.toHaveBeenCalled();
  });

  it("marks a meeting someone else started meanwhile", async () => {
    state.start.mockRejectedValue(
      new MinutesStartError("Someone else started minutes.", true),
    );
    render(<NewMinutesRecord />);
    await userEvent.click(
      screen.getByRole("button", { name: "Write minutes" }),
    );
    expect(await screen.findByText(/Has minutes/)).toBeInTheDocument();
    expect(state.refetchMeetings).toHaveBeenCalled();
    expect(state.replace).not.toHaveBeenCalled();
  });

  it("says so when the meetings don't load", () => {
    state.failed = true;
    render(<NewMinutesRecord />);
    expect(screen.getByText("Meetings didn't load")).toBeInTheDocument();
  });
});
