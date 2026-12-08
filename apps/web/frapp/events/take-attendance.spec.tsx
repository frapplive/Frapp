import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TakeAttendancePage } from "@repo/hooks/take-attendance-page";
import { TakeAttendance } from "./take-attendance";

/**
 * Take / Edit attendance on web (3A7, #7006; R3Attend): the head and tally,
 * the two groups with Mark all N here and Show all N, a tap per mark (and
 * on the held one to clear), Find a name, and the event page for someone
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
type Person = Ready["groups"]["marked"][number];

const person = (
  userId: string,
  mark: Person["mark"] = null,
  over: Partial<Person> = {},
): Person => ({
  userId,
  name: userId,
  fullName: userId,
  avatarUrl: null,
  mark,
  line: null,
  invited: true,
  ...over,
});

function ready(over: Partial<Ready> = {}): Ready {
  const notMarked = [
    person("Ben Carver"),
    person("Caleb Rhodes"),
    person("Devin Okafor", null, {
      line: {
        text: "Asked to be excused · Away for a family event",
        tone: "warn",
      },
    }),
    person("Dylan Frost"),
    person("Owen Park"),
  ];
  const marked = [
    person("Marcus Hale", "PRESENT", {
      line: { text: "Marked here by you just now", tone: "muted" },
    }),
    person("Jordan Ellis", "LATE"),
  ];
  return {
    status: "ready",
    event: { id: "e1", name: "Chapter" } as Ready["event"],
    title: "Take attendance",
    when: "Today, Sunday, December 6 · 6:48 – 7:48 PM",
    groups: {
      notMarked,
      marked,
      markAllIds: notMarked.map((entry) => entry.userId),
      tally: "1 here · 1 late · 5 not marked",
      total: 7,
      order: [...notMarked, ...marked].map((entry) => entry.userId),
    },
    tap: state.tap,
    markAllHere: state.markAll,
    markingAll: false,
    ...over,
  };
}

beforeEach(() => {
  for (const fn of [state.replace, state.close, state.push, state.tap, state.markAll]) {
    fn.mockReset();
  }
});
afterEach(cleanup);

describe("Take attendance on web", () => {
  it("draws the head, the tally and the two groups", () => {
    state.page = ready();
    render(<TakeAttendance eventId="e1" />);
    expect(
      screen.getByRole("heading", { level: 1, name: "Take attendance" }),
    ).toBeTruthy();
    expect(screen.getByText("1 here · 1 late · 5 not marked")).toBeTruthy();
    expect(screen.getByText("Not marked")).toBeTruthy();
    expect(screen.getByText("Marked")).toBeTruthy();
    expect(
      screen.getByText("Asked to be excused · Away for a family event"),
    ).toBeTruthy();
    // The first four, then Show all 5.
    expect(screen.queryByText("Owen Park")).toBeNull();
    expect(screen.getByRole("button", { name: "Show all 5" })).toBeTruthy();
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

  it("finds a name across both groups", async () => {
    state.page = ready();
    const user = userEvent.setup();
    render(<TakeAttendance eventId="e1" />);
    await user.type(screen.getByRole("searchbox"), "ar");
    expect(screen.getByText("3 names of 7")).toBeTruthy();
    expect(screen.getByText("Ben Carver")).toBeTruthy();
    expect(screen.getByText("Marcus Hale")).toBeTruthy();
    expect(screen.getByText("Owen Park")).toBeTruthy();
    expect(screen.queryByText("Not marked")).toBeNull();
  });

  it("offers only the clear for someone the event no longer invites", () => {
    state.page = ready({
      groups: {
        ...ready().groups,
        marked: [person("Left Member", "PRESENT", { invited: false })],
      },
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
