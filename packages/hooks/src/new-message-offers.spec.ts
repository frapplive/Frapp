import type { DraftPerson } from "@repo/chat-core/first-message";
import { describe, expect, it } from "vitest";
import { isAlone, whoIsOffered, type GroupIds } from "./new-message-offers";
import { outsidePersonFixture } from "./shared-conversation-fixtures";

const KAI = outsidePersonFixture();
const LEE = outsidePersonFixture({ user_id: "lee", name: "Lee Park" });
/** Someone who can only be asked. */
const KIM = outsidePersonFixture({
  user_id: "kim",
  name: "Kim Soto",
  reach: "request",
  can_group: false,
});
const MEMBERS = Array.from({ length: 20 }, (_, at) => `m${at}`);
const IDS: GroupIds = new Set(MEMBERS);
const outsiders = (count: number) =>
  Array.from({ length: count }, (_, at) =>
    outsidePersonFixture({ user_id: `o${at}` }),
  );
/** Whether a member here, one who can't be in a group, LEE and KIM can go in. */
const offers = (
  to: DraftPerson[],
  groupIds: GroupIds = IDS,
  findsPeople = true,
) => {
  const { own, outside, ...rest } = whoIsOffered({ to, groupIds, findsPeople });
  return {
    offered: [own("m19"), own("alum"), outside(LEE), outside(KIM)],
    ...rest,
  };
};
const ROOM = { full: null, over: false };

describe("whoIsOffered", () => {
  it("offers everyone while To is empty", () => {
    expect(offers([], null)).toMatchObject({
      ...ROOM,
      offered: [true, true, true, true],
      others: "offered",
    });
    expect(offers([], null, false)).toMatchObject({
      offered: [true, true, false, false],
      others: "none",
    });
  });

  it("offers the chapter's own beside its own, and others who could be with all of them", () => {
    expect(offers(["m0"])).toMatchObject({
      ...ROOM,
      // Kim is only written to alone.
      limited: true,
      offered: [true, true, true, false],
      others: "offered",
    });
  });

  it.each([
    ["one of them can't be in a group", ["m0", "no"], IDS, true, "none", true],
    ["the member finds nobody elsewhere", ["m0"], IDS, false, "none", false],
    ["it couldn't be read who can", ["m0"], "failed", true, "failed", false],
    ["it isn't read yet who can", ["m0"], null, true, "unread", false],
  ] as const)(
    "offers nobody else beside them when %s",
    (_, to, ids, finds, others, limited) => {
      expect(offers([...to], ids, finds)).toMatchObject({
        ...ROOM,
        offered: [true, true, false, false],
        others,
        limited,
      });
    },
  );

  it("offers nobody beside someone who is written to alone", () => {
    expect(isAlone([KIM])).toBe(true);
    expect(isAlone([KAI])).toBe(false);
    expect(isAlone(["m0"])).toBe(false);
    expect(offers([KIM])).toMatchObject({
      ...ROOM,
      offered: [false, false, false, false],
    });
  });

  it.each([[[KAI]], [[KAI, "m0"]], [["m0", KAI]]])(
    "offers only who could be with someone of another chapter",
    (to) => {
      expect(offers(to)).toMatchObject({
        ...ROOM,
        limited: true,
        offered: [true, false, true, false],
      });
      // Theirs aren't known, and the others still are.
      for (const ids of [null, "failed"] as const) {
        expect(offers(to, ids).offered).toEqual([false, false, true, false]);
      }
    },
  );

  it("never offers anyone twice, whichever chapter they are there for", () => {
    const sigma = { ...KAI.chapter, id: "sigma" };
    const kai = whoIsOffered({ to: [KAI], groupIds: IDS, findsPeople: true });
    expect(kai.outside({ ...KAI, chapter: sigma })).toBe(false);
    const here = whoIsOffered({
      to: ["m0", "kai"],
      groupIds: new Set(["m0", "kai"]),
      findsPeople: true,
    });
    expect(here.own("m0")).toBe(false);
    expect(here.outside(KAI)).toBe(false);
  });

  it("holds nine of the chapter's own, and more with somebody else", () => {
    const nine = MEMBERS.slice(0, 9);
    expect(offers(nine.slice(1)).offered[0]).toBe(true);
    expect(offers(nine)).toMatchObject({
      ...ROOM,
      offered: [false, false, true, false],
      ownFull: true,
    });
    // Not read yet who can: that isn't said to be the end of it.
    expect(offers(nine, null).full).toBeNull();
    for (const ids of [new Set<string>(), "failed"] as const) {
      expect(offers(nine, ids)).toMatchObject({ full: 10, over: false });
    }
    expect(offers([KAI, ...nine]).offered[0]).toBe(true);
  });

  it("holds nineteen with people of other chapters", () => {
    expect(offers([...outsiders(9), ...MEMBERS.slice(0, 9)])).toMatchObject({
      ...ROOM,
      offered: [true, false, true, false],
    });
    expect(offers([...outsiders(10), ...MEMBERS.slice(0, 9)])).toMatchObject({
      offered: [false, false, false, false],
      full: 20,
      over: false,
    });
  });

  it("says ten once nobody of another chapter is left with more than that", () => {
    expect(offers(MEMBERS.slice(0, 10))).toMatchObject({
      offered: [false, false, true, false],
      full: 10,
      over: true,
    });
  });
});
