import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNotificationWatch,
  notificationOpenSpanAttributes,
  type NotificationEnd,
  type PressedNotification,
} from "./notification-open";

const after = (ms: number) => vi.advanceTimersByTime(ms);

function watched() {
  const ends: [string, NotificationEnd, number][] = [];
  const watch = createNotificationWatch(({ id }, how, ms) =>
    ends.push([id, how, ms]),
  );
  let screen = "home";
  return {
    ends,
    watch,
    press: (more: Partial<PressedNotification> = {}) =>
      watch.pressed(
        {
          id: "one",
          category: "events",
          was: "open",
          promises: ["event"],
          ...more,
        },
        () => screen,
      ),
    /** A screen comes up; `waitedMs` since the press in the app that opened it. */
    opens: (name: string, waitedMs = 0) => {
      screen = name;
      watch.screenOpened(name, waitedMs);
    },
    shows: () => watch.screenShown(screen),
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("a pressed notification", () => {
  it("ends as the screen it promised has its content, or one under it", () => {
    for (const name of ["event", "event/tab"]) {
      const { ends, press, opens, shows } = watched();
      press().went();
      after(200);
      opens(name);
      after(300);
      shows();
      after(5_000);
      expect(ends).toEqual([["one", "shown", 500]]);
    }
  });

  it("opened the wrong one when the first to have its content is another", () => {
    // Its name only begins the same.
    for (const name of ["home", "events"]) {
      const { ends, press, opens, shows } = watched();
      press().went();
      opens(name);
      after(300);
      shows();
      after(999);
      expect(ends).toEqual([]);
      after(1);
      expect(ends).toEqual([["one", "wrong-screen", 300]]);
    }
  });

  it("isn't judged by a screen that moves on by itself", () => {
    const { ends, press, opens, shows } = watched();
    press().went();
    opens("meetings/[id]");
    shows();
    after(900);
    opens("event");
    after(2_000);
    shows();
    expect(ends).toEqual([["one", "shown", 2_900]]);
  });

  it("isn't judged by what was on the screen before it", () => {
    const { ends, press, opens, shows } = watched();
    const pressed = press();
    // Home, still loading behind the chapter it waits for.
    opens("home");
    shows();
    pressed.went();
    shows();
    after(5_000);
    expect(ends).toEqual([]);
    opens("event");
    shows();
    expect(ends).toEqual([["one", "shown", 5_000]]);
  });

  it("was left when the member goes elsewhere first", () => {
    const { ends, press, opens, shows, watch } = watched();
    press().went();
    after(500);
    // They pressed something else 100 ms ago, after the notification.
    opens("tasks", 100);
    shows();
    press({ id: "two" }).went();
    after(300);
    watch.left();
    press({ id: "three" });
    after(50);
    press({ id: "four" }).ended("left");
    expect(ends).toEqual([
      ["one", "left", 500],
      ["two", "left", 300],
      ["three", "left", 50],
      ["four", "left", 0],
    ]);
  });

  it("opened its own screen by the very press that opened it", () => {
    const { ends, press, opens, shows } = watched();
    // The bell's row: a press inside the app, just before.
    after(1_000);
    press().went();
    after(400);
    opens("home", 410);
    shows();
    after(1_000);
    expect(ends).toEqual([["one", "wrong-screen", 400]]);
  });

  it("opened the wrong one also when they leave that at once", () => {
    const { ends, press, opens, shows, watch } = watched();
    press().went();
    opens("home");
    shows();
    after(400);
    opens("event", 50);
    press({ id: "two" }).went();
    opens("home");
    shows();
    after(400);
    watch.left();
    expect(ends).toEqual([
      ["one", "wrong-screen", 0],
      ["two", "wrong-screen", 0],
    ]);
  });

  it("is wrong when the member was sent somewhere and nothing came up", () => {
    const { ends, press, opens, watch } = watched();
    press().went();
    after(9_999);
    expect(ends).toEqual([]);
    after(1);
    // It took them where they already were.
    opens("event");
    press({ id: "two" }).went();
    after(10_000);
    press({ id: "three", promises: ["tasks"] }).went();
    after(3_000);
    watch.left();
    after(10_000);
    expect(ends).toEqual([
      ["one", "wrong-screen", 10_000],
      ["two", "shown", 10_000],
      ["three", "left", 3_000],
    ]);
  });

  it("isn't judged by the clock of a double tap's first", () => {
    const { ends, press, opens, shows } = watched();
    const twice = (id: string) => {
      const pressed = press({ id });
      pressed.went();
      after(50);
      pressed.went();
    };
    // Its screen is there and never has its content.
    twice("one");
    opens("event");
    after(20_000);
    expect(ends).toEqual([]);
    // Nor does it judge the press after it.
    twice("two");
    opens("event");
    shows();
    after(9_800);
    press({ id: "three" }).went();
    after(300);
    opens("event");
    shows();
    expect(ends).toEqual([
      ["one", "left", 20_050],
      ["two", "shown", 50],
      ["three", "shown", 300],
    ]);
  });

  it("opened no wrong screen when what stands before the app is in its way", () => {
    const { ends, press, opens, shows } = watched();
    press().went();
    after(200);
    opens("terms");
    shows();
    after(5_000);
    // It is still there, and nothing opens over it.
    press({ id: "two" }).went();
    after(20_000);
    opens("join/token");
    press({ id: "three" }).stayed();
    expect(ends).toEqual([
      ["one", "left", 200],
      ["two", "left", 0],
      ["three", "wrong-screen", 0],
    ]);
  });

  it("is judged by the screen in front when it opens nothing", () => {
    const { ends, press, opens } = watched();
    press().stayed();
    opens("event/tab");
    press({ id: "two" }).stayed();
    expect(ends).toEqual([
      ["one", "wrong-screen", 0],
      ["two", "shown", 0],
    ]);
  });

  it("is never wrong when it promised no screen, and always when it names nothing it should", () => {
    const { ends, press } = watched();
    press({ promises: null }).stayed();
    press({ id: "two", promises: [] }).stayed();
    expect(ends.map(([, how]) => how)).toEqual(["shown", "wrong-screen"]);
  });

  it("waits for its message in a chat, and still sees that no chat opened", () => {
    const chat = { promises: ["channel"], untilMessage: true };
    const { ends, press, opens, shows } = watched();
    const first = press(chat);
    first.went();
    opens("channel/message");
    shows();
    after(3_000);
    expect(ends).toEqual([]);
    first.ended("shown");
    first.ended("left");
    press({ ...chat, id: "two" }).ended("unreachable");
    press({ ...chat, id: "three" }).went();
    opens("home");
    shows();
    after(1_000);
    expect(ends).toEqual([
      ["one", "shown", 3_000],
      ["two", "unreachable", 0],
      ["three", "wrong-screen", 0],
    ]);
  });

  it("is one press however often the phone hears of it, and an old one ends nothing", () => {
    const { ends, press, watch } = watched();
    const first = press();
    expect(watch.followed()?.id).toBe("one");
    after(100);
    expect(press({ was: "closed" })).toBe(first);
    expect(ends).toEqual([]);
    const second = press({ id: "two" });
    first.stayed();
    first.ended("shown");
    expect(ends).toEqual([["one", "left", 100]]);
    watch.forget();
    second.ended("shown");
    watch.left();
    expect(ends).toHaveLength(1);
  });
});

it("tells the span in the three words it has always had", () => {
  const word = (outcome: NotificationEnd) =>
    notificationOpenSpanAttributes({
      outcome,
      waitMs: 1,
      heldBefore: false,
      launchedApp: false,
      inThread: false,
    })["notification_open.outcome"];
  expect(
    (["shown", "unreachable", "left", "wrong-screen"] as const).map(word),
  ).toEqual(["shown", "unreachable", "left", "unreachable"]);
});
