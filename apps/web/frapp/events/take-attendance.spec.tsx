import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  TAKE_ATTENDANCE_WORDS,
  type TakeAttendancePage,
} from "@repo/hooks/take-attendance-page";
import {
  attendancePersonFixture as person,
  takeAttendanceReadyFixture,
} from "@repo/hooks/take-attendance-fixtures";
import { studyHoursAddress } from "@repo/hooks/points-tools";
import type { StudyWeekRead } from "@repo/hooks/study-hours";
import { studyMarking } from "@repo/hooks/study-marking";
import { AttendanceMarking } from "./take-attendance";

/**
 * Attendance marking in the event's People tab on web (3A7, #7006; R3Attend;
 * #6529; Paul, 2026-12-14): the tally, Everyone | Unmarked with Mark all N
 * here, one list with each row led by its place, a tap per mark (and on the
 * held one to clear), Find a name or number, and why there is no list for
 * someone who doesn't take its attendance. What it says is `useTakeAttendancePage`,
 * whose lines and order `take-attendance-page.spec.tsx` in `@repo/hooks`
 * holds.
 */

const state = vi.hoisted(() => ({
  page: { status: "loading" } as unknown,
  replace: vi.fn(),
  close: vi.fn(),
  push: vi.fn(),
  tap: vi.fn(),
  markAll: vi.fn(),
  setFilter: vi.fn(),
  give: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: state.push }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/address/address", () => ({
  replaceAddress: state.replace,
  closeAddress: state.close,
  pushAddress: vi.fn(),
}));
vi.mock("@repo/hooks/take-attendance-page", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("@repo/hooks/take-attendance-page")
  >()),
  useTakeAttendancePage: () => state.page,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => id,
    avatarFor: () => null,
    avatarTintFor: () => null,
  }),
}));

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;
type Person = Ready["list"]["people"][number];

/** Seven people in fraternal order, the last with no class. */
function everyone(): Person[] {
  return [
    person("Ben Carver", null, { place: 1 }),
    person("Marcus Hale", "PRESENT", {
      place: 2,
      line: { text: "Marked here by you just now", tone: "muted" },
    }),
    person("Caleb Rhodes", null, { place: 3 }),
    person("Devin Okafor", null, {
      place: 4,
      line: {
        text: "Asked to be excused · Away for a family event",
        tone: "warn",
      },
    }),
    person("Jordan Ellis", "LATE", { place: 5 }),
    person("Dylan Frost", null, { place: 6 }),
    person("Owen Park"),
  ];
}

function ready(over: Partial<Ready> = {}): Ready {
  return takeAttendanceReadyFixture(everyone(), {
    title: "Take attendance",
    when: "Today, Sunday, December 6 · 6:48 – 7:48 PM",
    setFilter: state.setFilter,
    tap: state.tap,
    markAllHere: state.markAll,
    ...over,
  });
}

beforeEach(() => {
  for (const fn of [
    state.replace,
    state.close,
    state.push,
    state.tap,
    state.markAll,
    state.setFilter,
    state.give,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("Attendance marking in People on web", () => {
  it("draws the tally, the filter and one list in order, each row led by its place", () => {
    state.page = ready();
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
    expect(screen.getByText("1 here · 1 late · 5 not marked")).toBeTruthy();
    const filter = screen.getByRole("radiogroup", { name: "Who to show" });
    expect(
      within(filter).getByRole("radio", { name: /^Everyone\s*7$/ }),
    ).toBeTruthy();
    expect(
      within(filter).getByRole("radio", { name: /^Unmarked\s*5$/ }),
    ).toBeTruthy();
    expect(
      screen.getByText("Asked to be excused · Away for a family event"),
    ).toBeTruthy();
    // One list, marked rows where they stand, nobody behind Show all.
    const rows = screen
      .getAllByRole("radiogroup")
      .map((group) => group.getAttribute("aria-label"))
      .filter((label) => label !== "Who to show");
    expect(rows).toEqual([
      "Ben Carver's attendance",
      "Marcus Hale's attendance",
      "Caleb Rhodes's attendance",
      "Devin Okafor's attendance",
      "Jordan Ellis's attendance",
      "Dylan Frost's attendance",
      "Owen Park's attendance",
    ]);
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText(", number 2")).toBeTruthy();
    expect(screen.queryByText(/^Show all/)).toBeNull();
  });

  it("draws no numbers in a chapter that keeps no classes", () => {
    const people = everyone().map((entry) => ({ ...entry, place: null }));
    state.page = ready({
      list: { ...ready().list, people, numbered: false },
      shown: people,
    });
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.queryByText(/number/)).toBeNull();
  });

  it("picks the filter, and draws what the model shows under it", async () => {
    const shown = everyone().filter((entry) => entry.mark === null);
    state.page = ready({ filter: "not_marked", shown });
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByText("Marcus Hale")).toBeNull();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /^Everyone\s*7$/ }));
    expect(state.setFilter).toHaveBeenCalledWith("everyone");
  });

  it("says everyone is marked when Unmarked has nobody left", () => {
    state.page = ready({ filter: "not_marked", shown: [] });
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.getByText("Everyone is marked.")).toBeTruthy();
  });

  it("marks with a tap, and a tap on the held one asks the model to clear it", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    const ben = screen.getByRole("radiogroup", {
      name: "Ben Carver's attendance",
    });
    await user.click(within(ben).getByRole("radio", { name: "Late" }));
    expect(state.tap).toHaveBeenCalledWith("Ben Carver", "LATE");

    const marcus = screen.getByRole("radiogroup", {
      name: "Marcus Hale's attendance",
    });
    const here = within(marcus).getByRole("radio", { name: "Here" });
    expect(here.getAttribute("aria-checked")).toBe("true");
    await user.click(here);
    expect(state.tap).toHaveBeenCalledWith("Marcus Hale", "PRESENT");
  });

  it("moves along a row's choices with the arrows without writing a mark", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    const marcus = screen.getByRole("radiogroup", {
      name: "Marcus Hale's attendance",
    });
    within(marcus).getByRole("radio", { name: "Here" }).focus();
    await user.keyboard("{ArrowRight}{Home}{End}");
    expect(state.tap).not.toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe("Excused");
    await user.keyboard(" ");
    expect(state.tap).toHaveBeenCalledWith("Marcus Hale", "EXCUSED");
  });

  it("marks everyone unmarked here", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Mark all 5 here" }));
    expect(state.markAll).toHaveBeenCalled();
  });

  it("finds a member by their number", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    await user.type(
      screen.getByRole("searchbox", { name: "Find a name or number" }),
      "4",
    );
    expect(screen.getByText("1 name of 7")).toBeTruthy();
    expect(screen.getByText("Devin Okafor")).toBeTruthy();
  });

  it("finds a name across everyone, marked or not", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<AttendanceMarking eventId="e1" />);
    await user.type(screen.getByRole("searchbox"), "ar");
    expect(screen.getByText("3 names of 7")).toBeTruthy();
    expect(screen.getByText("Ben Carver")).toBeTruthy();
    expect(screen.getByText("Marcus Hale")).toBeTruthy();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    expect(
      screen.queryByRole("radiogroup", { name: "Who to show" }),
    ).toBeNull();
  });

  it("offers only the clear for someone the event no longer invites", () => {
    state.page = ready({
      shown: [person("Left Member", "PRESENT", { invited: false })],
    });
    render(<AttendanceMarking eventId="e1" />);
    const row = screen.getByRole("radiogroup", {
      name: "Left Member's attendance",
    });
    expect(
      within(row).getByRole("radio", { name: "Late" }).hasAttribute("disabled"),
    ).toBe(true);
    expect(
      within(row).getByRole("radio", { name: "Here" }).hasAttribute("disabled"),
    ).toBe(false);
  });

  it("says why there is no list for someone who doesn't take attendance", () => {
    state.page = { status: "closed", event: { id: "e1" }, reason: "not_yours" };
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(
      screen.getByText(TAKE_ATTENDANCE_WORDS.closed.not_yours),
    ).toBeTruthy();
  });
});

/**
 * An event whose type counts as study hours (#8758): one press gives the
 * whole session, and the hours it gave can be changed or taken back. What
 * that writes is `take-attendance-page.ts`'s.
 */
describe("Attendance marking at a study event", () => {
  /** Wednesday, January 20, 2027. */
  const NOW = new Date(2027, 0, 20, 21);
  const owes = (
    id: string,
    done_minutes: number,
  ): StudyWeekRead["members"][number] => ({
    user_id: id,
    display_name: id,
    avatar_url: null,
    owed: { kind: "weekly", minutes: 180, due_on: null, done_minutes },
    sessions: [],
  });
  const WEEK: StudyWeekRead = {
    week_start: "2027-01-17",
    members: [owes("Dylan Frost", 60), owes("Owen Park", 0)],
  };
  const people = () => [
    person("Ben Carver"),
    person("Dylan Frost"),
    person("Marcus Hale", "PRESENT", {
      minutes: 120,
      length: "2 hours",
      line: { text: "Marked here by you just now", tone: "muted" },
    }),
    person("Owen Park"),
  ];
  /** A two-hour session, with who owes hours when the host may see it. */
  const study = (
    week: StudyWeekRead | null = null,
    over: Partial<Ready> = {},
    thisWeek = true,
  ) =>
    takeAttendanceReadyFixture(people(), {
      title: "Take attendance",
      when: null,
      setFilter: state.setFilter,
      tap: state.tap,
      markAllHere: state.markAll,
      study: studyMarking(120, week, thisWeek, NOW),
      give: state.give,
      ...over,
    });
  const lists = () =>
    screen.getAllByRole("list").map((list) => ({
      name: list.getAttribute("aria-label"),
      rows: within(list)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label")),
    }));

  it("gives the whole session with one press, and no Late or Excused", async () => {
    state.page = study();
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByRole("radio", { name: "Late" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Mark all/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", { name: "Mark Ben Carver here" }),
    );
    expect(state.give).toHaveBeenCalledWith("Ben Carver", 120);
  });

  it("changes how long someone was here, from the hours beside their name", async () => {
    state.page = study();
    render(<AttendanceMarking eventId="e1" />);
    await userEvent.click(
      screen.getByRole("button", {
        name: "Marcus Hale, 2 hours. Change how long",
      }),
    );
    expect(
      screen
        .getAllByRole("menuitemcheckbox")
        .map((item) => [item.textContent, item.getAttribute("aria-checked")]),
    ).toEqual([
      ["30 minutes", "false"],
      ["1 hour", "false"],
      ["1 hour 30 minutes", "false"],
      ["2 hours", "true"],
    ]);
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "1 hour 30 minutes" }),
    );
    expect(state.give).toHaveBeenCalledWith("Marcus Hale", 90);
  });

  it("takes the hours back with Not here", async () => {
    state.page = study();
    render(<AttendanceMarking eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^Marcus Hale/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Not here" }));
    expect(state.give).toHaveBeenCalledWith("Marcus Hale", null);
  });

  it("changes or clears a mark that gave no hours", async () => {
    state.page = study(null, {
      shown: [person("Ben Carver", "LATE"), person("Owen Park", "EXCUSED")],
    });
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByRole("button", { name: /^Mark .* here$/ })).toBeNull();
    await userEvent.click(
      screen.getByRole("button", {
        name: "Ben Carver, Late. Change how long",
      }),
    );
    expect(
      screen
        .getAllByRole("menuitemcheckbox")
        .map((item) => item.getAttribute("aria-checked")),
    ).toEqual(["false", "false", "false", "false"]);
    await userEvent.click(
      screen.getByRole("menuitemcheckbox", { name: "1 hour" }),
    );
    expect(state.give).toHaveBeenLastCalledWith("Ben Carver", 60);
    await userEvent.click(screen.getByRole("button", { name: /^Owen Park/ }));
    await userEvent.click(screen.getByRole("menuitem", { name: "Not here" }));
    expect(state.give).toHaveBeenLastCalledWith("Owen Park", null);
  });

  it("keeps the keyboard on the row as Here becomes hours and back", async () => {
    /** Each press lands, as the page's own mark does at once. */
    function Marking() {
      const [minutes, setMinutes] = useState<number | null>(null);
      state.page = study(null, {
        shown: [
          person("Ben Carver", minutes === null ? null : "PRESENT", {
            minutes,
            length: minutes === null ? null : "2 hours",
          }),
          person("Owen Park"),
        ],
        give: (_userId, given) => setMinutes(given),
      });
      return <AttendanceMarking eventId="e1" />;
    }
    const user = userEvent.setup();
    render(<Marking />);
    screen.getByRole("button", { name: "Mark Ben Carver here" }).focus();
    await user.keyboard("{Enter}");
    const hours = screen.getByRole("button", { name: /^Ben Carver, 2 hours/ });
    await waitFor(() => expect(hours).toHaveFocus());

    await user.keyboard("{Enter}");
    await user.keyboard("{End}{Enter}");
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Mark Ben Carver here" }),
      ).toHaveFocus(),
    );
    // The next person is one Tab away.
    await user.tab();
    expect(
      screen.getByRole("button", { name: "Mark Owen Park here" }),
    ).toHaveFocus();
  });

  it("puts who owes hours first, with how far along they are", () => {
    state.page = study(WEEK);
    render(<AttendanceMarking eventId="e1" />);
    expect(lists()).toEqual([
      {
        name: "Owe hours this week",
        rows: ["Mark Dylan Frost here", "Mark Owen Park here"],
      },
      {
        name: "Everyone else",
        rows: ["Mark Ben Carver here", "Marcus Hale, 2 hours. Change how long"],
      },
    ]);
    expect(screen.getByText("1 of 3 hours")).toBeInTheDocument();
    expect(screen.getByText("0 of 3 hours")).toBeInTheDocument();
  });

  it("opens the week from there, for a host who may see it", async () => {
    state.page = study(WEEK);
    render(<AttendanceMarking eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: "See the week" }));
    expect(state.push).toHaveBeenCalledWith(studyHoursAddress());
  });

  it("says nothing of who owes hours to a host who may not see it", () => {
    state.page = study(null);
    render(<AttendanceMarking eventId="e1" />);
    expect(lists()).toHaveLength(1);
    expect(screen.queryByText(/owe hours|of 3 hours/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "See the week" })).toBeNull();
  });

  it("doesn't link an earlier week, which the page can't open on", () => {
    state.page = study(WEEK, {}, false);
    render(<AttendanceMarking eventId="e1" />);
    expect(screen.getByText("Owe hours that week")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "See the week" })).toBeNull();
  });

  it("counts who is here in place of a tally, and says when nobody is", async () => {
    state.page = study();
    const { rerender } = render(<AttendanceMarking eventId="e1" />);
    expect(screen.queryByText(/not marked|unmarked/i)).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: /^Here\s*1$/ }));
    expect(state.setFilter).toHaveBeenCalledWith("here");
    state.page = study(null, { filter: "here", shown: [] });
    rerender(<AttendanceMarking eventId="e1" />);
    expect(screen.getByText("Nobody is marked here yet.")).toBeInTheDocument();
  });

  it("only takes hours back from someone the event no longer invites", async () => {
    state.page = study(null, {
      shown: [
        person("Left Member", "PRESENT", {
          minutes: 60,
          length: "1 hour",
          invited: false,
        }),
      ],
    });
    render(<AttendanceMarking eventId="e1" />);
    await userEvent.click(screen.getByRole("button", { name: /^Left Member/ }));
    expect(screen.queryByRole("menuitemcheckbox")).toBeNull();
    expect(
      screen.getByRole("menuitem", { name: "Not here" }),
    ).toBeInTheDocument();
  });
});
