import {
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useCalendarMoves } from "./calendar-moves";
import { openFromList } from "./calendar-panel";

/**
 * What the browser's Back and Forward find after something in Calendar is
 * opened and closed (#8673), on jsdom's own history.
 */
const router = vi.hoisted(() => ({
  push: vi.fn(),
  // Between the shell's pages the kit's router moves in place, marks kept.
  replace: vi.fn((href: string) =>
    window.history.replaceState(window.history.state, "", href),
  ),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const here = () => window.location.pathname + window.location.search;
const moves = () => renderHook(() => useCalendarMoves()).result.current;

/** Runs `move`, then waits for the Back or Forward it asked for. */
async function landing(move: () => void): Promise<string> {
  const landed = new Promise((done) =>
    window.addEventListener("popstate", done, { once: true }),
  );
  move();
  await landed;
  return here();
}

function List() {
  return (
    <div onClickCapture={openFromList}>
      <a href="/events?view=tasks&task=t1">Task</a>
      <a href="/events?event=e1">Event</a>
      <a href="/events?new=1">New event</a>
      <a href="/chat?channel=c1">Channel</a>
    </div>
  );
}

beforeEach(() => {
  router.push.mockClear();
  router.replace.mockClear();
  window.history.pushState({}, "", "/home");
  window.history.pushState({}, "", "/events");
});
afterEach(cleanup);

describe("opening and closing in Calendar", () => {
  it.each([
    ["Task", "/events?view=tasks&task=t1"],
    ["Event", "/events?event=e1"],
  ])(
    "%s: closing goes Back to the list, Forward opens it again, and Back again leaves Calendar",
    async (name, address) => {
      render(<List />);
      fireEvent.click(screen.getByText(name));
      expect(here()).toBe(address);
      expect(await landing(() => moves().close("/events"))).toBe("/events");
      expect(await landing(() => window.history.forward())).toBe(address);
      expect(await landing(() => moves().close("/events"))).toBe("/events");
      expect(await landing(() => window.history.back())).toBe("/home");
    },
  );

  it("still closes with Back after stepping to other rows", async () => {
    moves().open("/events?event=e1");
    moves().step("/events?event=e2");
    expect(here()).toBe("/events?event=e2");
    expect(await landing(() => moves().close("/events"))).toBe("/events");
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it("closes from a page opened over the panel to the list, past the panel", async () => {
    moves().open("/events?event=e1");
    moves().open("/events?event=e1&full=1");
    expect(await landing(() => moves().close("/events"))).toBe("/events");
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it.each([
    ["a day", "/events?day=2026-12-08", "/events?day=2026-12-08&event=e1"],
    ["Tasks", "/events?view=tasks", "/events?view=tasks&event=e1"],
  ])(
    "closes from the full page to the list as it was opened over, on %s",
    async (_how, list, panel) => {
      window.history.replaceState({}, "", list);
      moves().open(panel);
      moves().open("/events?event=e1&full=1");
      expect(await landing(() => moves().close(list))).toBe(list);
      expect(await landing(() => window.history.back())).toBe("/home");
    },
  );

  it("closes to the list past another record opened from it", async () => {
    moves().open("/events?event=e1");
    moves().open("/events?event=e2");
    expect(await landing(() => moves().close("/events"))).toBe("/events");
  });

  it("keeps the day picked under what is opened, and closes to it", async () => {
    const day = "/events?day=2026-12-08";
    window.history.replaceState({}, "", day);
    // A menu's or a page's own link names only the record.
    moves().open("/events?event=e1");
    expect(here()).toBe("/events?event=e1&day=2026-12-08");
    expect(await landing(() => moves().close(day))).toBe(day);
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it("keeps Tasks under what is opened from it, and goes back to the days from there", async () => {
    const tasks = "/events?view=tasks";
    moves().open(tasks);
    moves().open("/events?task=t1");
    expect(here()).toBe("/events?task=t1&view=tasks");
    expect(await landing(() => moves().close(tasks))).toBe(tasks);
    expect(await landing(() => moves().leaveTasks())).toBe("/events");
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it("closes an event, a form or a task's own page opened from Tasks to Tasks", async () => {
    const tasks = "/events?view=tasks";
    moves().open(tasks);
    for (const [opened, back] of [
      ["/events?event=e1&full=1", "/events"],
      ["/events?new=1", "/events"],
      ["/events?task=t1&full=1", tasks],
    ] as const) {
      moves().open(opened);
      expect(await landing(() => moves().close(back))).toBe(tasks);
    }
  });

  it("closes a task's own page to the days when it was opened from them", async () => {
    moves().open("/events?task=t1&full=1");
    expect(await landing(() => moves().close("/events?view=tasks"))).toBe(
      "/events",
    );
  });

  it("closes a form to the day it was opened over, and what it made to the day too", async () => {
    const day = "/events?day=2026-12-08";
    window.history.replaceState({}, "", day);
    moves().open("/events?new=1&day=2026-12-08");
    expect(await landing(() => moves().close(day))).toBe(day);
    moves().open("/events?new=1&day=2026-12-08");
    moves().step(`${day}&event=made`);
    expect(await landing(() => moves().close(day))).toBe(day);
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it("closes Edit to the record, not the list under it", async () => {
    moves().open("/events?event=e1");
    moves().open("/events?event=e1&edit=1");
    expect(await landing(() => moves().close("/events?event=e1"))).toBe(
      "/events?event=e1",
    );
  });

  it("puts the list in place of an event a link opened, so Back leaves as it would have", async () => {
    window.history.replaceState({}, "", "/events?event=e1");
    moves().close("/events");
    expect(here()).toBe("/events");
    expect(await landing(() => window.history.back())).toBe("/home");
  });

  it("leaves other pages to the router", () => {
    moves().open("/chat");
    expect(router.push).toHaveBeenCalledWith("/chat");
    moves().close("/chat");
    expect(router.replace).toHaveBeenCalledWith("/chat");
  });
});

describe("a pressed link in the list", () => {
  it("keeps Tasks beside a record whose link names only the record", () => {
    window.history.replaceState({}, "", "/events?view=tasks");
    render(<List />);
    fireEvent.click(screen.getByText("Event"));
    expect(here()).toBe("/events?event=e1&view=tasks");
  });

  it.each(["New event", "Channel"])(
    "leaves %s, which opens no row, to the link",
    (name) => {
      render(<List />);
      const link = screen.getByText(name);
      // jsdom would try to follow it.
      link.addEventListener("click", (event) => {
        expect(event.defaultPrevented).toBe(false);
        event.preventDefault();
      });
      fireEvent.click(link);
      expect(here()).toBe("/events");
    },
  );

  it("leaves a press meant for a new tab to the browser", () => {
    render(<List />);
    const link = screen.getByText("Event");
    link.addEventListener("click", (event) => {
      expect(event.defaultPrevented).toBe(false);
      event.preventDefault();
    });
    fireEvent.click(link, { ctrlKey: true });
    fireEvent.click(link, { metaKey: true });
    expect(here()).toBe("/events");
  });
});
