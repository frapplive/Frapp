import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Link } from "@repo/ui/web/page-move";
import { goBack, inShell, shown } from "@/tests/in-shell";
import { Pane } from "../ui/pane";
import { PaneHeader } from "../ui/pane-header";
import { useListSteps } from "./list-steps";

vi.mock("./reads-notices", () => ({ ReadsNotices: () => null }));
const scrolled = vi.hoisted(() => [] as (string | null)[]);
vi.mock("@repo/ui/web/scroll-within", () => ({
  scrollWithin: (row: HTMLElement | null) =>
    scrolled.push(row?.textContent ?? null),
}));

/** Up and Down through a list with one of its rows open beside it (#8003). */
const E1 = "/events?event=e1";
const TASK = "/events?task=t1";
const E2 = "/events?event=e2";

function List() {
  const steps = useListSteps(["event", "task"]);
  const [menu, setMenu] = useState(false);
  return (
    <Pane {...steps}>
      <PaneHeader title="List" />
      <Link href={E1}>First</Link>
      {/* Not a row the list steps through, and a second link to a row. */}
      <Link href="/meetings/m1">Minutes</Link>
      <Link href={E1}>First, again</Link>
      <Link href={TASK}>A task</Link>
      <Link href={E2}>Last</Link>
      <input aria-label="Search" />
      <button onClick={() => setMenu(true)}>More</button>
      {menu ? <div role="menu" /> : null}
    </Pane>
  );
}

const open = (at = "/events", form?: "narrow") =>
  inShell({
    at,
    form,
    sidebar: (go) => <button onClick={() => go(E2)}>Up next</button>,
    draw: ({ address }) =>
      address === "/events" ? (
        <List />
      ) : (
        <Pane>
          <PaneHeader title="Record" />
          <button>In the record</button>
          <Link href={E2}>The next event</Link>
        </Pane>
      ),
  });
const press = (name: string) =>
  userEvent.click(screen.getByText(name, { exact: true }));
const keys = (pressed: string) => userEvent.keyboard(pressed);

beforeEach(() => void scrolled.splice(0));
afterEach(cleanup);

it("opens the row below or above in the same pane, one step of Back from the list", async () => {
  open();
  await press("First");
  await keys("{ArrowDown}");
  expect(shown().address).toBe(TASK);
  await keys("{ArrowDown}");
  expect(shown().address).toBe(E2);
  expect(scrolled).toEqual(["First", "A task", "Last"]);
  await keys("{ArrowUp}");
  expect(shown().address).toBe(TASK);
  await goBack();
  expect(shown()).toMatchObject({ address: "/events", over: null });
});

it("leaves the list where it is when the record beside it opens another", async () => {
  open();
  await press("First");
  await press("The next event");
  expect(shown()).toMatchObject({ address: E2, size: "side" });
  await goBack();
  expect(shown().address).toBe(E1);
  expect(scrolled).toEqual(["First"]);
});

it("leaves the list where it is for a row's event opened from the sidebar", async () => {
  open();
  await press("Up next");
  expect(shown()).toMatchObject({ address: E2, size: "side" });
  await keys("{Escape}");
  await waitFor(() => expect(shown().over).toBeNull());
  expect(scrolled).toEqual([]);
  expect(screen.getByText("Up next")).toHaveFocus();
});

it("stops at either end", async () => {
  open();
  await press("First");
  await keys("{ArrowUp}");
  expect(shown().address).toBe(E1);
  await keys("{ArrowDown}{ArrowDown}{ArrowDown}");
  expect(shown().address).toBe(E2);
});

it("puts the focus on the row it stopped at once the record closes", async () => {
  open();
  await press("First");
  await keys("{ArrowDown}");
  await act(async () => (document.activeElement as HTMLElement).blur());
  await press("In the record");
  await keys("{Escape}");
  await waitFor(() => expect(shown().over).toBeNull());
  await waitFor(() => expect(screen.getByText("A task")).toHaveFocus());
});

it.each([
  ["a field", () => userEvent.click(screen.getByLabelText("Search"))],
  ["a menu", () => press("More")],
  ["the record", () => press("In the record")],
])("leaves the keys to %s", async (_, take) => {
  open();
  await press("First");
  await take();
  await keys("{ArrowDown}");
  expect(shown().address).toBe(E1);
});

it("leaves a press with another key held to the browser", async () => {
  open();
  await press("First");
  for (const held of ["Shift", "Alt", "Control", "Meta"]) {
    await keys(`{${held}>}{ArrowDown}{/${held}}`);
  }
  expect(shown().address).toBe(E1);
});

it("does nothing with no row open, or with the list out of sight", async () => {
  open();
  await keys("{ArrowDown}");
  expect(shown().over).toBeNull();
  // A record of another kind is not one of its rows.
  await press("Minutes");
  await keys("{ArrowDown}");
  expect(shown().address).toBe("/meetings/m1");
  cleanup();

  open(E1, "narrow");
  await keys("{ArrowDown}");
  expect(shown().address).toBe(E1);
});
