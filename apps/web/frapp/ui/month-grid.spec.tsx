import { useState } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { MonthGrid, type MonthGridCell } from "./month-grid";

/** Same focus regex `keyboard.spec.tsx` checks across the kit. */
const FOCUS_MARK =
  /fr:(after:)?focus(-visible)?:(after:)?(outline-focus|border-accent-primary)/;

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

afterEach(cleanup);

function cell(overrides: Partial<MonthGridCell> = {}): MonthGridCell {
  return {
    day: "2026-12-08",
    number: "8",
    inMonth: true,
    today: false,
    chips: [],
    label: "Tuesday, December 8",
    href: "/events?day=2026-12-08",
    ...overrides,
  };
}

describe("MonthGrid", () => {
  it("stretches the day link over the cell with an inset focus mark and one Tab stop", () => {
    render(
      <MonthGrid
        label="December"
        weekdays={WEEKDAYS}
        weeks={[
          [
            cell({
              chips: [
                {
                  key: "e1",
                  title: "Chapter meeting",
                  color: "sky",
                  kind: "event",
                  href: "/events?event=e1",
                },
                {
                  key: "b1",
                  title: "Alex's birthday",
                  color: null,
                  kind: "birthday",
                },
              ],
              hiddenEvents: {
                label: "+2",
                expanded: false,
                onToggle: () => {},
                chips: [
                  {
                    key: "e2",
                    title: "Study hall",
                    color: "green",
                    kind: "event",
                    href: "/events?event=e2",
                  },
                ],
              },
              tasks: {
                label: "3 tasks due",
                expanded: false,
                onToggle: () => {},
                chips: [
                  {
                    key: "t1",
                    title: "Submit roster",
                    color: null,
                    kind: "task",
                    href: "/events?task=t1",
                  },
                ],
              },
            }),
          ],
        ]}
      />,
    );

    const gridcell = screen.getByRole("gridcell");
    expect(gridcell.className).toContain("fr:relative");

    const dayLink = within(gridcell).getByRole("link", {
      name: "Tuesday, December 8",
    });
    expect(dayLink.getAttribute("href")).toBe("/events?day=2026-12-08");
    expect(dayLink.className).toContain("fr:after:absolute");
    expect(dayLink.className).toContain("fr:after:inset-0");
    expect(dayLink.className).toContain("fr:focus-visible:after:rounded-tile");
    expect(FOCUS_MARK.test(dayLink.className)).toBe(true);

    // Event chips are siblings of the day link, never nested inside it, with tabIndex=-1.
    const eventChip = within(gridcell).getByRole("link", {
      name: "Chapter meeting",
    });
    expect(dayLink.contains(eventChip)).toBe(false);
    expect(eventChip.getAttribute("tabindex")).toBe("-1");
    expect(eventChip.className).toContain("fr:relative");

    // Birthday chip lets clicks reach the stretched day link.
    const birthday = within(gridcell).getByText("Alex's birthday").closest("span")!
      .parentElement!;
    expect(birthday.className).toContain("fr:pointer-events-none");

    // Only one Tab stop in the entire day cell.
    const tabStops = Array.from(
      gridcell.querySelectorAll<HTMLElement>("a[href], button"),
    ).filter((el) => el.getAttribute("tabindex") !== "-1");
    expect(tabStops).toEqual([dayLink]);
  });

  it("holds the open day with aria-selected and bg-held", () => {
    render(
      <MonthGrid
        label="December"
        weekdays={WEEKDAYS}
        weeks={[[cell({ current: true })]]}
      />,
    );
    const gridcell = screen.getByRole("gridcell");
    expect(gridcell.getAttribute("aria-selected")).toBe("true");
    expect(gridcell.className).toContain("fr:bg-held");
  });

  it("unfolds and folds '3 tasks due' and '+2' in place", async () => {
    function ControlledMonthGrid() {
      const [eventsOpen, setEventsOpen] = useState(false);
      const [tasksOpen, setTasksOpen] = useState(false);
      return (
        <MonthGrid
          label="December"
          weekdays={WEEKDAYS}
          weeks={[
            [
              cell({
                hiddenEvents: {
                  label: "+2",
                  expanded: eventsOpen,
                  onToggle: () => setEventsOpen((open) => !open),
                  chips: [
                    {
                      key: "e2",
                      title: "Study hall",
                      color: "green",
                      kind: "event",
                      href: "/events?event=e2",
                    },
                    {
                      key: "e3",
                      title: "Philanthropy",
                      color: "pink",
                      kind: "event",
                      href: "/events?event=e3",
                    },
                  ],
                },
                tasks: {
                  label: "3 tasks due",
                  expanded: tasksOpen,
                  onToggle: () => setTasksOpen((open) => !open),
                  chips: [
                    {
                      key: "t1",
                      title: "Submit roster",
                      color: null,
                      kind: "task",
                      href: "/events?task=t1",
                    },
                    {
                      key: "t2",
                      title: "Book room",
                      color: null,
                      kind: "task",
                      href: "/events?task=t2",
                      current: true,
                    },
                  ],
                },
              }),
            ],
          ]}
        />
      );
    }

    render(<ControlledMonthGrid />);

    const tasksButton = screen.getByRole("button", { name: "3 tasks due" });
    expect(tasksButton.getAttribute("aria-expanded")).toBe("false");
    expect(tasksButton.getAttribute("tabindex")).toBe("-1");
    expect(tasksButton.className).toContain("fr:pointer-coarse:min-h-touch");
    expect(screen.queryByRole("link", { name: "Submit roster" })).toBeNull();

    await userEvent.click(tasksButton);
    expect(tasksButton.getAttribute("aria-expanded")).toBe("true");
    const taskLink = screen.getByRole("link", { name: "Submit roster" });
    expect(taskLink.getAttribute("href")).toBe("/events?task=t1");
    expect(screen.getByRole("link", { name: "Book room" }).getAttribute("aria-current")).toBe("true");

    await userEvent.click(tasksButton);
    expect(tasksButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "Submit roster" })).toBeNull();

    const moreButton = screen.getByRole("button", { name: "+2" });
    expect(moreButton.getAttribute("aria-expanded")).toBe("false");
    expect(moreButton.className).toContain("fr:pointer-coarse:min-h-touch");
    expect(screen.queryByRole("link", { name: "Study hall" })).toBeNull();

    await userEvent.click(moreButton);
    expect(moreButton.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: "Study hall" }).getAttribute("href")).toBe(
      "/events?event=e2",
    );
    expect(screen.getByRole("link", { name: "Philanthropy" })).toBeTruthy();

    await userEvent.click(moreButton);
    expect(moreButton.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("link", { name: "Study hall" })).toBeNull();
  });

  it("renders a cell without href with no link and no hover fill", () => {
    render(
      <MonthGrid
        label="December"
        weekdays={WEEKDAYS}
        weeks={[[cell({ href: undefined })]]}
      />,
    );
    const gridcell = screen.getByRole("gridcell");
    expect(within(gridcell).queryByRole("link")).toBeNull();
    expect(gridcell.className).not.toContain("fr:hover:bg-fill-hover");
    expect(gridcell.className).not.toContain("fr:bg-held");
  });
});
