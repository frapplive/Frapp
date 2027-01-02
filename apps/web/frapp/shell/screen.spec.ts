import { describe, expect, it } from "vitest";
import {
  landsAs,
  opened,
  paneKeyOf,
  panesOf,
  rootOf,
  stepped,
  withAddressIn,
  without,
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

  it("on a place leaves everything that was open", () => {
    expect(after(EVENT, "/documents")).toEqual(place("/documents"));
  });

  it("on what is on screen already changes nothing", () => {
    const now = after(EVENT);
    expect(opened(now, paneKeyOf(chat), EVENT)).toBeNull();
    expect(opened(chat, paneKeyOf(chat), chat.address)).toBeNull();
  });

  it("on what is open but out of sight brings it back", () => {
    const alone = { ...after(MINUTES), over: after(EVENT), alone: true };
    expect(seen(alone)).toBe(`${MINUTES} | -`);
    expect(seen(opened(alone, paneKeyOf(alone), EVENT)!.to)).toBe(
      `${chat.address} | ${EVENT}`,
    );
  });

  it("on another item of the page at the side opens it in the middle", () => {
    const now = after(MINUTES);
    const next = opened(now, paneKeyOf(chat), "/meetings/m2")!;
    expect(seen(next.to)).toBe(`/meetings/m2 | ${chat.address}`);
    expect(next.insteadOver).toBe(chat);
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
    expect(seen(without(people, paneKeyOf(both)))).toBe(
      `${chat.address} | ${PEOPLE}`,
    );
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

describe("one in place of another", () => {
  it("puts what a form made where the form was, at the size it opens at", () => {
    const form = after("/events?new=event");
    expect(seen(form)).toBe(`/events?new=event | ${chat.address}`);
    expect(seen(stepped(form, paneKeyOf(form), EVENT))).toBe(
      `${chat.address} | ${EVENT}`,
    );
  });

  it("shows a page once when what was opened over it turns out to be it", () => {
    const draft = after("/events?minutes=m1");
    const again = opened(draft, null, MINUTES)!.to;
    expect(seen(again)).toBe(`${MINUTES} | ${draft.address}`);
    expect(stepped(again, paneKeyOf(again), draft.address)).toEqual(draft);
  });

  it("keeps the next of the same sort the size the last was made", () => {
    const large: Screen = { ...after(TASK), size: "middle" };
    const next = stepped(large, null, "/events?task=t2");
    expect(seen(next)).toBe(`/events?task=t2 | ${chat.address}`);
  });

  it("keeps a new message beside the page once it is a conversation", () => {
    const calendar = place("/events");
    const writing = opened(calendar, "/events", "/messages?new=1", {
      at: "side",
    })!.to;
    const sent = stepped(writing, paneKeyOf(writing), "/messages?channel=c2");
    expect(seen(sent)).toBe("/events | /messages?channel=c2");
    // On its own page it stays a place.
    const alone = place("/messages?new=1");
    expect(stepped(alone, null, "/messages?channel=c2")).toEqual(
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

  it("moves the page at the side without touching what is open", () => {
    const now = after(MINUTES);
    const next = stepped(now, paneKeyOf(chat), "/chat?channel=c2");
    expect(seen(next)).toBe(`${MINUTES} | /chat?channel=c2`);
  });
});

describe("with room for one", () => {
  it("shows what was opened last", () => {
    expect(seen(after(EVENT), true)).toBe(`${EVENT} | -`);
    expect(seen(after(MINUTES), true)).toBe(`${MINUTES} | -`);
  });
});
