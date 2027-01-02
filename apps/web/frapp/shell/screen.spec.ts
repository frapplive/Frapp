import { describe, expect, it } from "vitest";
import {
  backOf,
  expanded,
  landsAs,
  namedFor,
  opened,
  paneKeyOf,
  panesOf,
  rootOf,
  shrunk,
  stepped,
  swapped,
  withAddressIn,
  type Screen,
} from "./screen";

const EVENT = "/events?event=e1";
const EVENT_2 = "/events?event=e2";
const TASK = "/events?task=t1";
const MINUTES = "/meetings/m1";
const place = (address: string): Screen => ({
  address,
  size: "middle",
  over: null,
});
const chat = place("/chat?channel=c1");

/** The screen after each press in turn, each in the pane opened last. */
const after = (...presses: string[]): Screen =>
  presses.reduce(
    (now, address) => opened(now, paneKeyOf(now), address)?.to ?? now,
    chat,
  );

/** "middle | side": what stands where. */
const seen = (screen: Screen, single = false) => {
  const panes = panesOf(screen, single);
  const at = (spot: string) =>
    panes.find((pane) => pane.spot === spot)?.screen.address ?? "-";
  return `${at("middle")} | ${at("side")}`;
};

/**
 * What opens in the pane of the record it was pressed in, with the arrow back
 * to that one, as a record over Chat. Two presses of each row of the table.
 */
describe("a record opened in its opener's own pane", () => {
  const VISIT = "/events?council=v1";
  const SUGGESTION = "/suggestions?suggestion=s1";
  it.each([
    [EVENT, EVENT_2],
    [EVENT, VISIT],
    [VISIT, EVENT],
    [VISIT, "/events?council=v2"],
    [TASK, "/events?task=t2"],
    [TASK, `${TASK}&edit=1`],
    ["/events?posting=p1", "/events?posting=p1&edit=1"],
    [MINUTES, "/events?minutes=m1"],
    ["/profile?open=service", EVENT],
    ["/profile?open=points", TASK],
    ["/members?member=u1&points=1", EVENT],
    ["/members?member=u1&points=1", TASK],
    [
      "/recruitment?season=s1&candidate=c1",
      "/recruitment?season=s1&chapter=h1",
    ],
    [
      "/recruitment?season=s1&chapter=h1",
      "/recruitment?season=s1&candidate=c1",
    ],
    ["/chapters?chapter=h1", "/council-events?council-event=v1"],
    ["/council-events?council-event=v1", "/council-events?council-event=v2"],
    ["/suggestions?panel=new", SUGGESTION],
    [SUGGESTION, `${SUGGESTION}&edit=1`],
  ])("%s, then %s", (opener, address) => {
    const first = after(opener);
    expect(first.over).toEqual(chat);
    const { to, insteadOver } = opened(first, paneKeyOf(first), address)!;
    expect(to).toMatchObject({ address, size: first.size, over: chat });
    expect(backOf(to)).toEqual(first);
    expect(insteadOver).toBeUndefined();
  });
});

/** The presses that say which they are (`pressedTo`), and what none can say. */
describe("a press that puts a record somewhere other than its kind opens", () => {
  it.each([EVENT_2, TASK])(
    "opens %s, named in an event's own minutes, beside them",
    (address) => {
      const minutes = after(EVENT);
      const pressed = opened(minutes, paneKeyOf(minutes), address, {
        at: "in-minutes",
      })!;
      expect(seen(pressed.to)).toBe(`${EVENT} | ${address}`);
      expect(backOf(pressed.to)).toEqual(minutes);
    },
  );

  it("opens an event from the meeting beside a conversation in the middle", () => {
    const pressed = opened(chat, paneKeyOf(chat), EVENT, {
      at: "open-in-calendar",
    })!;
    expect(seen(pressed.to)).toBe(`${EVENT} | ${chat.address}`);
  });

  it("is heard for nothing but a conversation where it only says a side", () => {
    for (const address of [EVENT, TASK, MINUTES, "/documents?document=d1"]) {
      for (const at of ["side", "middle", "result"] as const) {
        expect(opened(chat, paneKeyOf(chat), address, { at })).toEqual(
          opened(chat, paneKeyOf(chat), address),
        );
      }
    }
    const calendar = place("/events");
    for (const at of ["side", "middle"] as const) {
      expect(
        opened(calendar, "/events", chat.address, { at })!.to,
      ).toMatchObject({ size: at, over: calendar });
    }
  });
});

describe("a link from outside", () => {
  it("opens the suggestions board over chat, which has no row of its own", () => {
    expect(seen(landsAs("/suggestions"))).toBe("/suggestions | -");
    expect(rootOf(landsAs("/suggestions")).address).toBe("/chat");
    expect(seen(landsAs("/suggestions?suggestion=s1"))).toBe(
      "/suggestions | /suggestions?suggestion=s1",
    );
  });

  it("opens an event beside its Calendar, and minutes by themselves", () => {
    expect(seen(landsAs(EVENT))).toBe(`/events | ${EVENT}`);
    expect(seen(landsAs(MINUTES))).toBe(`${MINUTES} | -`);
    expect(rootOf(landsAs(MINUTES)).address).toBe("/documents?type=minutes");
  });

  it("opens an edit over what it changes", () => {
    const form = landsAs("/events?event=e1&edit=1");
    expect(seen(form)).toBe("/events?event=e1&edit=1 | -");
    expect(form.over?.address).toBe(EVENT);
    expect(rootOf(form).address).toBe("/events");
  });

  it("opens Settings over chat", () => {
    const settings = landsAs("/settings/roles");
    expect(settings.size).toBe("window");
    expect(seen(settings)).toBe("/chat | -");
  });
});

describe("a press", () => {
  it("in the sidebar leaves the page in the middle", () => {
    expect(seen(opened(after(EVENT), null, TASK)!.to)).toBe(
      `${chat.address} | ${TASK}`,
    );
    expect(seen(opened(after(MINUTES), null, TASK)!.to)).toBe(
      `${MINUTES} | ${TASK}`,
    );
  });

  it("in no pane goes back to all that was open, by every way", () => {
    const two = after(EVENT);
    // What takes the side from a record has an arrow to it, and its X closes
    // to the page.
    const task = opened(two, null, TASK)!.to;
    expect(backOf(task)).toEqual(two);
    expect(task.over).toEqual(chat);
    // What takes the middle goes back to the two, by the page's name.
    const minutes = opened(two, null, MINUTES)!.to;
    expect(seen(minutes)).toBe(`${MINUTES} | ${chat.address}`);
    expect(backOf(minutes)).toEqual(two);
    expect(namedFor(minutes, false)).toBe(chat);
    expect(namedFor(minutes, true)).toEqual(two);
  });

  it("on a place leaves everything that was open", () => {
    expect(after(EVENT, "/documents")).toEqual(place("/documents"));
  });

  it("on what is on screen already changes nothing", () => {
    const now = after(EVENT);
    expect(opened(now, paneKeyOf(chat), EVENT)).toBeNull();
    expect(opened(chat, paneKeyOf(chat), chat.address)).toBeNull();
  });

  it("on what is open but out of sight brings it back", () => {
    // Under something opened to check.
    const now = opened(after(MINUTES), paneKeyOf(after(MINUTES)), EVENT)!.to;
    const back = opened(now, paneKeyOf(now), MINUTES, { single: true })!;
    expect(seen(back.to, true)).toBe(`${MINUTES} | -`);
    expect(back.to).toMatchObject({ address: MINUTES, over: chat });
    // Back is then what its arrow goes back to.
    expect(back.insteadOver).toBe(chat);
    // The page in the middle's own, out of sight while that has the window.
    const large: Screen = { ...after(MINUTES), alone: true };
    const conversation = opened(large, paneKeyOf(large), chat.address);
    expect(conversation!.to).toEqual(chat);
  });

  it("on another item of the page at the side opens it in the middle", () => {
    const now = after(MINUTES);
    const next = opened(now, paneKeyOf(chat), "/meetings/m2")!;
    expect(seen(next.to)).toBe(`/meetings/m2 | ${chat.address}`);
    expect(next.insteadOver).toBe(chat);
  });

  it("on another day's New event takes the place of the one that is open", () => {
    const on = (day: string) => `/events?new=event&day=${day}`;
    const first = opened(place("/events"), "/events", on("2026-08-04"))!.to;
    // From the day at the side, and from New over the sidebar.
    for (const key of ["/events", null]) {
      const next = opened(first, key, on("2026-08-05"))!;
      expect(seen(next.to)).toBe(`${on("2026-08-05")} | /events`);
      expect(next.insteadOver?.address).toBe("/events");
    }
  });

  it("that takes the middle from a page with something at its side keeps both for the way back", () => {
    const now = after(EVENT);
    for (const [address, where] of [
      [MINUTES, `${MINUTES} | ${chat.address}`],
      // A vote opens by itself.
      ["/rush?vote=v1", "/rush?vote=v1 | -"],
    ] as const) {
      const next = opened(now, paneKeyOf(chat), address)!;
      expect(seen(next.to)).toBe(where);
      expect(next.insteadOver).toBeUndefined();
      expect(next.to.from).toEqual(now);
      // The next one in the list takes its place, and leads back to the same.
      const other = opened(next.to, paneKeyOf(chat), "/meetings/m2");
      if (address === MINUTES) {
        expect(other!.insteadOver).toEqual(now);
        expect(other!.to.from).toEqual(now);
      }
    }
  });

  it("on a part of the page at the side opens it over both, and back at that page is the two again", () => {
    const EDITOR = "/events?minutes=m1";
    const PEOPLE = `${EVENT}&tab=people`;
    const both = after(EVENT, EDITOR);
    expect(seen(both)).toBe(`${EDITOR} | ${EVENT}`);
    const people = opened(both, paneKeyOf(both), PEOPLE)!.to;
    expect(seen(people)).toBe(`${EDITOR} | ${PEOPLE}`);
    // The one in the middle still goes back to the event, not to its part.
    expect(people.over!.over).toMatchObject({ address: EVENT });
    expect(withAddressIn(people, paneKeyOf(people), EVENT)).toEqual(both);
    // With the one between them done, the part stands beside what the page did.
    expect(seen(swapped(people, EDITOR, backOf(both)!))).toBe(
      `${chat.address} | ${PEOPLE}`,
    );
  });

  it("on adding to Backwork goes back to both pages that were open", () => {
    const ADD = "/backwork/upload";
    const resources = place("/documents");
    const key = paneKeyOf(resources);
    const two = opened(resources, key, "/documents?panel=upload")!.to;
    expect(opened(two, key, ADD)!.to).toEqual({
      ...place(ADD),
      from: two,
      beside: true,
    });
    // A page under another place's own is no part of it.
    const tasks = place("/events?view=tasks");
    expect(opened(tasks, paneKeyOf(tasks), ADD)!.to).toEqual({
      ...place(ADD),
      from: tasks,
    });
    expect(landsAs(ADD)).toEqual(place(ADD));
  });

  it("on a page under its place's own goes back to where it was pressed", () => {
    const TASKS = "/events?view=tasks";
    const tasks = (now: Screen, key: string | null = null) =>
      opened(now, key, TASKS)?.to;
    expect(tasks(chat)).toEqual({ ...place(TASKS), from: chat });
    // Both pages that were open, by the name of the one it was pressed in.
    const two = after(EVENT);
    expect(tasks(two, paneKeyOf(two))).toEqual({ ...place(TASKS), from: two });
    for (const key of [paneKeyOf(chat), null]) {
      expect(tasks(two, key)).toEqual({
        ...place(TASKS),
        from: two,
        beside: true,
      });
    }
    // From the page above it, and by a link, that page is the way back.
    const days = place("/events?day=2026-04-28");
    expect(tasks(days, paneKeyOf(days))).toEqual(place(TASKS));
    expect(tasks(days)).toEqual(place(TASKS));
    expect(landsAs(TASKS)).toEqual(place(TASKS));
    // Already under what is open, it shows alone and goes back as it did.
    const over = opened(tasks(chat)!, "/events", `${TASKS}&task=t1`)!.to;
    expect(seen(over)).toBe(`${TASKS} | ${TASKS}&task=t1`);
    expect(tasks(over)).toMatchObject({ ...place(TASKS), from: chat });
    expect(tasks(tasks(chat)!)).toBeUndefined();
  });

  it("in Settings closes its window, and the arrow goes back to it", () => {
    const settings = after("/settings/roles");
    const next = opened(settings, paneKeyOf(settings), EVENT)!.to;
    expect(seen(next)).toBe(`${chat.address} | ${EVENT}`);
    expect(next.from).toEqual(settings);
  });

  it("over Settings, in Search or on a toast, is one in Settings", () => {
    const settings = after("/settings/roles");
    for (const key of [null, paneKeyOf(chat)]) {
      for (const address of [EVENT, MINUTES, "/documents"]) {
        for (const single of [false, true]) {
          const next = opened(settings, key, address, { single })!;
          expect(backOf(next.to)).toEqual(settings);
          expect(next.insteadOver).toBeUndefined();
        }
      }
      // Another of its pages is a step in the same window.
      expect(opened(settings, key, "/settings/billing")!.to).toEqual({
        ...settings,
        address: "/settings/billing",
      });
    }
    // Open under it already, it shows, and still goes back there.
    const over = after(EVENT, "/settings/roles");
    expect(opened(over, null, EVENT)!.to).toMatchObject({
      address: EVENT,
      from: over,
    });
    // What the page under it opens of its own stays under it.
    const moved = opened(settings, paneKeyOf(chat), "/chat?channel=c2")!.to;
    expect(moved).toMatchObject({
      address: "/settings/roles",
      over: { address: "/chat?channel=c2" },
    });
  });

  it("in Settings on a place leaves everything, with an arrow back to it", () => {
    const settings = after(EVENT, "/settings/roles");
    const next = opened(
      settings,
      paneKeyOf(settings),
      "/members?tab=invited",
    )!.to;
    expect(seen(next)).toBe("/members?tab=invited | -");
    expect(next.over).toBeNull();
    expect(next.from).toEqual(settings);
  });

  it("in Settings on the page under it shows that page, with the same arrow", () => {
    const settings = after("/settings/roles");
    const press = (at?: "side") =>
      opened(settings, paneKeyOf(settings), chat.address, { at })!.to;
    for (const next of [press(), press("side")]) {
      expect(seen(next)).toBe(`${chat.address} | -`);
      expect(next.from).toEqual(settings);
    }
  });

  it("on the next event keeps the pane, its size and the way back", () => {
    const large: Screen = { ...after(EVENT), size: "full" };
    const next = opened(large, paneKeyOf(large), EVENT_2)!.to;
    expect(next.size).toBe("full");
    expect(next.from?.address).toBe(EVENT);
    expect(next.over).toBe(chat);
  });

  it("keeps no more of the way back from place to place than it can show", () => {
    const many = Array.from({ length: 30 }, () => [
      "/settings/members",
      "/members?tab=invited",
    ]).flat();
    expect(JSON.stringify(after(...many)).length).toBeLessThan(2_000);
  });

  it("always leads back to a place, however many were opened", () => {
    const many = Array.from({ length: 30 }, (_, at) =>
      at % 2 ? `/meetings/m${at}` : `/events?task=t${at}`,
    );
    const screen = after(...many);
    expect(rootOf(screen)).toEqual(chat);
    expect(JSON.stringify(screen).length).toBeLessThan(2_000);
  });
});

/**
 * The arrow and the browser's Back are two ways to one place, whatever was
 * open and wherever the press was: every pair of presses, one after another.
 */
describe("what an arrow goes back to", () => {
  const PRESSES = [
    [EVENT],
    [EVENT_2],
    [`${EVENT}&edit=1`],
    [`${EVENT}&tab=people`],
    ["/events?minutes=m1"],
    ["/events?new=event"],
    [TASK],
    [MINUTES],
    ["/events"],
    ["/events?view=tasks"],
    ["/documents?folder=a"],
    ["/documents?document=d1"],
    ["/chat?channel=c2"],
    ["/chat?channel=c2", "side"],
    ["/chat?channel=c2", "result"],
    ["/settings/roles"],
    ["/suggestions"],
    ["/rush?vote=v1"],
  ] as const;
  const keysOf = (screen: Screen): string[] => [
    paneKeyOf(screen),
    ...(screen.over ? keysOf(screen.over) : []),
  ];
  const at = (screen: Screen) => [screen.address, screen.over?.address];

  it.each([
    ["two", false],
    ["one", true],
  ])("is what Back shows, with room for %s", (_, single) => {
    const wrong: string[] = [];
    const walk = (now: Screen, left: number, path: string) => {
      for (const key of [null, ...keysOf(now)]) {
        for (const [address, where] of PRESSES) {
          const move = opened(now, key, address, { at: where, single });
          if (!move) continue;
          const { to, insteadOver } = move;
          const pressed = `${path}, ${address} in ${key}`;
          const arrow = backOf(to);
          // A page that moves in its own pane has its own way back.
          const moved = keysOf(now).includes(paneKeyOf(to));
          if (arrow && !moved && `${at(arrow)}` !== `${at(insteadOver ?? now)}`)
            wrong.push(pressed);
          if (left > 0) walk(to, left - 1, pressed);
        }
      }
    };
    walk(chat, 1, "chat");
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

/**
 * Minutes being written over their event, and what is pressed in them about
 * that event, which is out of sight where there is room for one pane.
 */
describe("a press in the middle on the page out of sight under it", () => {
  const EDITOR = "/events?minutes=m1";
  const PEOPLE = `${EVENT}&tab=people`;
  const both = after(EVENT, EDITOR);
  const over = (address: string, now = both, single = true) =>
    opened(now, paneKeyOf(now), address, { single })!;

  it.each([
    ["a part of it", PEOPLE],
    ["the page itself", EVENT],
  ])("on %s opens over the middle, whose way back stays", (_, address) => {
    const { to, insteadOver } = over(address);
    expect(seen(to, true)).toBe(`${address} | -`);
    expect(insteadOver).toBeUndefined();
    // The arrow, Escape and Back all go to what was being written.
    expect(backOf(to)).toEqual(both);
    expect(backOf(to.over!)?.address).toBe(EVENT);
  });

  it("does the same where the middle has the window to itself", () => {
    for (const way of [{ alone: true }, { size: "full" }] as const) {
      const now: Screen = { ...both, ...way };
      for (const address of [PEOPLE, EVENT]) {
        const { to } = over(address, now, false);
        expect(seen(to)).toBe(`${EDITOR} | ${address}`);
        expect(backOf(to)).toEqual(now);
      }
    }
  });

  it("goes back to the middle by the part's own arrow, which names the page", () => {
    const people = over(PEOPLE).to;
    expect(withAddressIn(people, paneKeyOf(people), EVENT)).toEqual(both);
  });

  it("shows the page when its own link is pressed in a part opened over it", () => {
    const people = over(PEOPLE).to;
    const event = over(EVENT, people).to;
    expect(seen(event, true)).toBe(`${EVENT} | -`);
    expect(backOf(event)).toEqual(both);
  });

  it("goes back to the middle from the page by its own link, as it was", () => {
    const event = over(EVENT).to;
    const editor = over(EDITOR, event);
    expect(seen(editor.to, true)).toBe(`${EDITOR} | -`);
    expect(editor.to).toEqual(both);
  });

  it("opens a conversation to check over it, and its own folder in its place", () => {
    const minutes = after(MINUTES);
    const sent = opened(minutes, paneKeyOf(minutes), chat.address, {
      at: "side",
      single: true,
    })!.to;
    expect(sent.address).toBe(chat.address);
    expect(backOf(sent)).toEqual(minutes);

    const folder = place("/documents?folder=Rush");
    const file = opened(folder, paneKeyOf(folder), "/documents?document=d1")!;
    const up = over(folder.address, file.to);
    expect(up.to).toEqual(folder);
  });
});

describe("the page an arrow is named for", () => {
  const TASKS = "/events?view=tasks";
  it("is the one it goes back to, and of two there again the one pressed in", () => {
    const two = after(EVENT);
    const tasks = opened(two, null, TASKS)!.to;
    expect(namedFor(tasks, false)).toBe(chat);
    // With room for one the record shows alone, and is what it goes back to.
    expect(namedFor(tasks, true)).toEqual(two);
    expect(namedFor(two, true)).toBe(chat);
    expect(namedFor(chat, true)).toBeNull();
    const form = landsAs("/events?task=t1&edit=1");
    expect(namedFor(form, false)?.address).toBe(TASK);
  });
});

describe("chat under two pages a link opened", () => {
  it("is drawn out of sight until it says which conversation it is", () => {
    const board = landsAs("/suggestions?panel=new");
    const keys = (screen: Screen) =>
      panesOf(screen, false).map(({ key, spot }) => `${key} ${spot}`);
    expect(keys(board)).toEqual([
      "/chat hidden",
      `${paneKeyOf(board.over!)} middle`,
      `${paneKeyOf(board)} side`,
    ]);
    const named = {
      ...board,
      over: {
        ...board.over!,
        over: { ...board.over!.over!, title: "# general" },
      },
    };
    expect(keys(named)).toHaveLength(2);
    // Any other place says its name by its address.
    expect(keys(landsAs("/events?event=e1&edit=1"))).toHaveLength(2);
  });
});

describe("one in place of another", () => {
  it("puts what a form made where the form was, at the size it opens at", () => {
    const form = after("/events?new=event");
    expect(seen(form)).toBe(`/events?new=event | ${chat.address}`);
    expect(seen(stepped(form, EVENT))).toBe(`${chat.address} | ${EVENT}`);
  });

  it("shows a page once when what was opened over it turns out to be it", () => {
    const draft = after("/events?minutes=m1");
    const again = opened(draft, null, MINUTES)!.to;
    expect(seen(again)).toBe(`${MINUTES} | ${draft.address}`);
    expect(stepped(again, draft.address)).toEqual(draft);
  });

  it("keeps the next of the same sort the size the last was made", () => {
    const large: Screen = { ...after(TASK), size: "middle" };
    const next = stepped(large, "/events?task=t2");
    expect(seen(next)).toBe(`/events?task=t2 | ${chat.address}`);
  });

  it("keeps a new message beside the page once it is a conversation", () => {
    const calendar = place("/events");
    const writing = opened(calendar, "/events", "/messages?new=1", {
      at: "side",
    })!.to;
    const sent = stepped(writing, "/messages?channel=c2");
    expect(seen(sent)).toBe("/events | /messages?channel=c2");
    // On its own page it stays a place.
    const alone = place("/messages?new=1");
    expect(stepped(alone, "/messages?channel=c2")).toEqual(
      place("/messages?channel=c2"),
    );
  });

  it("says it is a search's result for as long as it is the one open", () => {
    const found = opened(chat, null, "/chat?channel=c2&message=m9", {
      at: "result",
    })!.to;
    expect(seen(found)).toBe(`/chat?channel=c2&message=m9 | ${chat.address}`);
    expect(found.result).toBe(true);
    const event = opened(found, paneKeyOf(found), EVENT)!.to;
    expect(event.result).toBeUndefined();
  });

  it("stands as it opens under what was opened over the form", () => {
    const form = after("/events?new=event");
    const covered = opened(form, null, TASK)!.to;
    const shows = swapped(covered, form.address, stepped(form, EVENT));
    expect(seen(shows)).toBe(`${EVENT} | ${TASK}`);
    expect(shows.over).toMatchObject({ size: "side", over: chat });
    expect(shows.over!.title).toBeUndefined();
  });

  it("is what an arrow leads to, where that was the page it is in place of", () => {
    const two = after(EVENT);
    const tasks = opened(two, null, "/events?view=tasks")!.to;
    const next = swapped(tasks, EVENT, stepped(two, EVENT_2));
    expect(backOf(next)).toMatchObject({ address: EVENT_2, over: chat });
    // And nothing is touched where it isn't there.
    expect(swapped(tasks, TASK, chat)).toBe(tasks);
  });

  it("moves the page at the side without touching what is open", () => {
    const now = after(MINUTES);
    const to = stepped(chat, "/chat?channel=c2");
    const next = swapped(now, chat.address, to);
    expect(seen(next)).toBe(`${MINUTES} | /chat?channel=c2`);
  });
});

describe("the size a record gives the window back to", () => {
  it("is the one it had: the side, or the middle beside its page", () => {
    const event = after(EVENT);
    const large = { ...event, ...expanded(event) };
    expect(seen(large)).toBe(`${EVENT} | -`);
    // With room for one it stands alone too, and is still at the side of it.
    expect(seen({ ...large, ...shrunk(large) })).toBe(seen(event));
    const middle: Screen = { ...event, size: "middle" };
    const whole = { ...middle, ...expanded(middle) };
    expect(seen({ ...whole, ...shrunk(whole) })).toBe(seen(middle));
    // The next of its sort stands as it did, and another thing as it opens.
    const next = stepped(large, EVENT_2);
    expect(shrunk(next).size).toBe("side");
    expect(opened(large, paneKeyOf(large), TASK)!.to.shrinksTo).toBe(undefined);
  });
});

describe("with room for one", () => {
  it("shows what was opened last", () => {
    expect(seen(after(EVENT), true)).toBe(`${EVENT} | -`);
    expect(seen(after(MINUTES), true)).toBe(`${MINUTES} | -`);
  });
});
