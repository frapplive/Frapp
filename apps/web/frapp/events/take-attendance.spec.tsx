import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TakeAttendancePage } from "@repo/hooks/take-attendance-page";
import { TakeAttendance } from "./take-attendance";

/**
 * Take / Edit attendance on web (3A7, #7006; R3Attend; #6529): the head and
 * tally, Everyone | Not marked with Mark all N here, one list with each row
 * led by its place, a tap per mark (and on the held one to clear), Find a
 * name or number, and the event page for someone
 * who doesn't take its attendance. What it says is `useTakeAttendancePage`,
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
  ...(await importOriginal<typeof import("@repo/hooks/take-attendance-page")>()),
  useTakeAttendancePage: () => state.page,
}));
vi.mock("./event-page", () => ({
  EventPage: () => <p>The event page</p>,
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

const person = (
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person => ({
  userId,
  name: userId,
  fullName: userId,
  place: null,
  avatarUrl: null,
  mark,
  line: null,
  invited: true,
  ...over,
});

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
  const people = everyone();
  const unmarked = people.filter((entry) => entry.mark === null);
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    title: "Take attendance",
    when: "Today, Sunday, December 6 · 6:48 – 7:48 PM",
    list: {
      people,
      numbered: true,
      notMarked: unmarked.length,
      markAllIds: unmarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: 7,
    },
    filter: "everyone",
    setFilter: state.setFilter,
    shown: people,
    tap: state.tap,
    markAllHere: state.markAll,
    markingAll: false,
    ...over,
  };
}

beforeEach(() => {
  for (const fn of [
    state.replace,
    state.close,
    state.push,
    state.tap,
    state.markAll,
    state.setFilter,
  ]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("Take attendance on web", () => {
  it("draws the head, the tally, the filter and one list in order, each row led by its place", () => {
    state.page = ready();
    render(<TakeAttendance eventId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Take attendance" }),
    ).toBeTruthy();
    expect(screen.getByText("1 here · 1 late · 5 not marked")).toBeTruthy();
    const filter = screen.getByRole("radiogroup", { name: "Who to show" });
    expect(within(filter).getByRole("radio", { name: /^Everyone\s*7$/ })).toBeTruthy();
    expect(within(filter).getByRole("radio", { name: /^Not marked\s*5$/ })).toBeTruthy();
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
    render(<TakeAttendance eventId="e1" />);
    expect(screen.queryByText("2")).toBeNull();
    expect(screen.queryByText(/number/)).toBeNull();
  });

  it("picks the filter, and draws what the model shows under it", async () => {
    const shown = everyone().filter((entry) => entry.mark === null);
    state.page = ready({ filter: "not_marked", shown });
    const user = userEvent.setup();
    render(<TakeAttendance eventId="e1" />);
    expect(screen.queryByText("Marcus Hale")).toBeNull();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /^Everyone\s*7$/ }));
    expect(state.setFilter).toHaveBeenCalledWith("everyone");
  });

  it("says everyone is marked when Not marked has nobody left", () => {
    state.page = ready({ filter: "not_marked", shown: [] });
    render(<TakeAttendance eventId="e1" />);
    expect(screen.getByText("Everyone is marked.")).toBeTruthy();
  });

  it("is Edit attendance after the event", () => {
    state.page = ready({ title: "Edit attendance" });
    render(<TakeAttendance eventId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Edit attendance" }),
    ).toBeTruthy();
  });

  it("marks with a tap, and a tap on the held one asks the model to clear it", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<TakeAttendance eventId="e1" />);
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
    render(<TakeAttendance eventId="e1" />);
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
    render(<TakeAttendance eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Mark all 5 here" }));
    expect(state.markAll).toHaveBeenCalled();
  });

  it("finds a member by their number", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<TakeAttendance eventId="e1" />);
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
    render(<TakeAttendance eventId="e1" />);
    await user.type(screen.getByRole("searchbox"), "ar");
    expect(screen.getByText("3 names of 7")).toBeTruthy();
    expect(screen.getByText("Ben Carver")).toBeTruthy();
    expect(screen.getByText("Marcus Hale")).toBeTruthy();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "Who to show" })).toBeNull();
  });

  it("offers only the clear for someone the event no longer invites", () => {
    state.page = ready({
      shown: [person("Left Member", "PRESENT", { invited: false })],
    });
    render(<TakeAttendance eventId="e1" />);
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

  it("goes back to the event with Done", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<TakeAttendance eventId="e1" />);
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(state.close).toHaveBeenCalledWith(["attend"]);
  });

  it("shows the event page, and drops the mark, for someone who doesn't take attendance", () => {
    state.page = { status: "closed", event: { id: "e1" }, reason: "not_yours" };
    render(<TakeAttendance eventId="e1" />);
    expect(screen.getByText("The event page")).toBeTruthy();
    expect(state.replace).toHaveBeenCalledWith({ attend: null });
  });
});
