import { describe, expect, it } from "vitest";
import {
  visitAsksMe,
  visitHeadline,
  visitMine,
  visitNotHere,
  visitPhase,
  visitShowsGoing,
  visitsToFill,
  visitToFillLine,
  type CouncilVisitDetail,
} from "./council-visits";

const START = new Date(2027, 1, 2, 19).toISOString();
const END = new Date(2027, 1, 2, 20, 30).toISOString();
const before = new Date(2027, 1, 1, 12);
const during = new Date(2027, 1, 2, 19, 10);
const after = new Date(2027, 1, 3, 9);
const clock = (instant: string) => `at ${new Date(instant).getHours()}`;

const visit = (over: Partial<CouncilVisitDetail> = {}): CouncilVisitDetail =>
  ({
    id: "v",
    name: "Prevention workshop",
    description: null,
    location: "Union 214",
    starts_at: START,
    ends_at: END,
    need_kind: "number",
    need_value: 8,
    need_roles: [],
    check_in_open: false,
    check_in_used: false,
    council: { id: "c", name: "Interfraternity Council", mark_text: "IFC" },
    needed: 8,
    here: 0,
    people: 0,
    going: 0,
    my_pick: null,
    my_roles: [],
    open_roles: [],
    my_check_in_at: null,
    going_people: [],
    roles: [],
    here_people: [],
    ...over,
  }) as CouncilVisitDetail;

const going = (user_id: string, cant = false) => ({
  user_id,
  name: user_id,
  title: null,
  cant,
  picked_by_name: "Sam",
});
const here = (user_id: string | null) => ({
  id: `h-${user_id}`,
  chapter_id: "k",
  name: user_id ?? "Typed",
  typed: user_id === null,
  roles: [],
  checked_in_at: START,
  user_id,
});

describe("who a council's event asks (#8909)", () => {
  it("asks everyone for a number until somebody is picked", () => {
    expect(visitAsksMe(visit())).toBe(true);
    expect(visitAsksMe(visit({ going: 3 }))).toBe(false);
    expect(visitAsksMe(visit({ going: 3, my_pick: "going" }))).toBe(true);
    expect(visitAsksMe(visit({ my_pick: "cant" }))).toBe(false);
  });

  it("asks everyone for a share, and only the holder for a role", () => {
    expect(visitAsksMe(visit({ need_kind: "percent", going: 3 }))).toBe(true);
    expect(visitAsksMe(visit({ need_kind: "roles" }))).toBe(false);
    expect(
      visitAsksMe(visit({ need_kind: "roles", my_roles: ["President"] })),
    ).toBe(true);
  });
});

describe("roles nobody fills", () => {
  it("wait in Needs you until the event is over", () => {
    const open = visit({ need_kind: "roles", open_roles: ["Social chair"] });
    expect(visitsToFill([open, visit()], before)).toEqual([open]);
    expect(visitsToFill([open], after)).toEqual([]);
    expect(visitToFillLine(open, before)).toMatch(/^Social chair · /);
    expect(
      visitToFillLine({ ...open, open_roles: ["A", "B"] }, before),
    ).toMatch(/^2 roles · /);
  });
});

describe("what the page is about", () => {
  it("moves from who goes, to who is here, to who came", () => {
    expect(visitPhase(visit(), before)).toBe("ahead");
    expect(visitPhase(visit({ check_in_open: true }), during)).toBe("here");
    expect(visitPhase(visit({ check_in_used: true }), after)).toBe("after");
  });

  it("says nobody came only where check-in opened", () => {
    expect(visitPhase(visit(), after)).toBe("ahead");
    expect(visitHeadline(visit(), after)).toBeNull();
  });

  it("gives one figure for each", () => {
    expect(visitHeadline(visit(), before)).toEqual({
      words: "8 of you have to be there",
      share: null,
      short: false,
    });
    expect(
      visitHeadline(visit({ check_in_open: true, here: 6, people: 6 }), during),
    ).toEqual({ words: "6 of 8 here", share: 0.75, short: false });
    expect(
      visitHeadline(visit({ check_in_used: true, here: 6, people: 6 }), after),
    ).toEqual({ words: "6 of 8 were there", share: 0.75, short: true });
    expect(
      visitHeadline(
        visit({
          need_kind: "anyone",
          needed: 0,
          check_in_used: true,
          people: 1,
        }),
        after,
      ),
    ).toEqual({ words: "1 was there", share: null, short: false });
  });

  it("lists who is going to whoever picks them, then to everyone", () => {
    expect(visitShowsGoing(visit(), true)).toBe(true);
    expect(visitShowsGoing(visit(), false)).toBe(false);
    expect(visitShowsGoing(visit({ need_kind: "percent" }), true)).toBe(false);
    expect(visitShowsGoing(visit({ going_people: [going("a")] }), false)).toBe(
      true,
    );
  });
});

describe("who isn't here", () => {
  const active = [
    { id: "a", name: "a" },
    { id: "b", name: "b" },
  ];
  it("is the rest of the chapter where a share of it is asked", () => {
    const at = visit({
      need_kind: "percent",
      here_people: [here("a"), here(null)],
    });
    expect(visitNotHere(at, active)).toEqual([{ id: "b", name: "b" }]);
  });
  it("is who was picked otherwise, without who said they can't", () => {
    const at = visit({
      going_people: [going("a"), going("c"), going("d", true)],
      here_people: [here("a")],
    });
    expect(visitNotHere(at, active)).toEqual([{ id: "c", name: "c" }]);
  });
});

describe("the member's own line", () => {
  it("offers the other answer to who was picked", () => {
    const mine = visit({ my_pick: "going", going_people: [going("me")] });
    expect(visitMine(mine, "me", before, clock)).toEqual({
      title: "You're going",
      detail: "Picked by Sam",
      answer: { cant: true, label: "Can't make it" },
    });
    expect(
      visitMine({ ...mine, my_pick: "cant" }, "me", before, clock)?.answer,
    ).toEqual({ cant: false, label: "I can go" });
  });

  it("is their check-in once they are here, and nothing else after", () => {
    const at = visit({ my_check_in_at: START });
    expect(visitMine(at, "me", during, clock)).toEqual({
      title: "You're here",
      detail: "at 19",
      answer: null,
    });
    expect(visitMine(at, "me", after, clock)).toBeNull();
    expect(visitMine(visit(), "me", before, clock)).toBeNull();
  });
});
