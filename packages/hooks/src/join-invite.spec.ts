import { describe, expect, it } from "vitest";
import {
  MONTHS_LATER_DAYS,
  arrivedHouse,
  inviteHeadingWords,
  invitePanelLine,
  inviteSharerName,
  joinInviteFrom,
  type InviteHouse,
  type InviteSharer,
} from "./join-invite";
import { JOIN_WORDS } from "@repo/validation";
import type { InviteDetails } from "./invite-card";
import type { House } from "./use-house";

/**
 * #6560. The join flow's invite cases (`N-InviteStates`), told the same way
 * on web and the phone. People are made up: Northfield, at State University.
 */

const NOW = new Date("2026-11-20T12:00:00.000Z");
const RECENT = "2026-11-10T12:00:00.000Z";
const LONG_AGO = new Date(
  NOW.getTime() - (MONTHS_LATER_DAYS + 1) * 24 * 60 * 60 * 1000,
).toISOString();

const MARCUS: InviteSharer = {
  first_name: "Marcus",
  last_initial: "H",
  role_title: "Treasurer",
  avatar_url: "https://storage.example/signed/marcus?token=short",
};

/** The newest class (Spring 2027) moved in at `newestAt`; Fall long before. */
function house(joinedAt = RECENT, newestAt = RECENT): InviteHouse {
  return {
    classes: [
      { id: "class-fall", name: "Fall 2026" },
      { id: "class-spring", name: "Spring 2027" },
    ],
    members: [
      {
        id: "m-1",
        initials: "EB",
        avatar_url: "https://storage.example/signed/eb?token=short",
        pledge_class_id: "class-fall",
        joined_at: joinedAt,
      },
      {
        id: "m-2",
        initials: "JS",
        avatar_url: null,
        pledge_class_id: "class-spring",
        joined_at: newestAt,
      },
      {
        id: "m-3",
        initials: "TW",
        avatar_url: null,
        pledge_class_id: "class-spring",
        joined_at: newestAt,
      },
    ],
    invited_pending: 2,
  };
}

function card(
  overrides: Partial<Pick<InviteDetails, "state" | "sharer" | "house">> = {},
): Pick<InviteDetails, "state" | "sharer" | "house"> {
  return { state: "live", sharer: MARCUS, house: house(), ...overrides };
}

describe("joinInviteFrom", () => {
  it("live: the sharer, the lit house, and a window by the door", () => {
    const invite = joinInviteFrom(card(), { now: NOW });

    expect(invite.case).toBe("live");
    expect(invite.sharerName).toBe("Marcus H.");
    expect(invite.houseState).toBe("lit");
    expect(invite.house).toEqual({ home: 3, total: 5, yours: "seat" });
    expect(invite.mine).toBeNull();
  });

  it("counts the visitor when no invite is waiting, so joining never makes 4 of 3", () => {
    const invite = joinInviteFrom(
      card({ house: { ...house(), invited_pending: 0 } }),
      { now: NOW },
    );
    expect(invite.house).toMatchObject({ home: 3, total: 4 });
    expect(arrivedHouse(invite, true).counts).toMatchObject({
      home: 4,
      total: 4,
    });
  });

  it("no-sharer: a live link nobody shared", () => {
    const invite = joinInviteFrom(card({ sharer: null }), { now: NOW });
    expect(invite.case).toBe("no-sharer");
    expect(invite.sharerName).toBeNull();
    expect(invite.houseState).toBe("lit");
  });

  it.each(["expired", "used", "off", "locked"] as const)(
    "expired: a %s link is grey, with no counts",
    (state) => {
      // Even if a house came, a dead link never draws it.
      const invite = joinInviteFrom(card({ state }), { now: NOW });
      expect(invite.case).toBe("expired");
      expect(invite.state).toBe(state);
      expect(invite.houseState).toBe("greyed");
      expect(invite.house).toBeNull();
      expect(invite.newestClass).toBeNull();
      // The sharer's name stays, for "Text Marcus".
      expect(invite.sharerName).toBe("Marcus H.");
    },
  );

  it("already-member: their own window lit on a live link's house", () => {
    const live = joinInviteFrom(card(), { viewerMemberId: "m-2", now: NOW });
    expect(live.case).toBe("already-member");
    expect(live.houseState).toBe("lit");
    expect(live.house).toEqual({ home: 3, total: 5, yours: "home" });
    expect(live.mine).toEqual({ joinedAt: RECENT, className: "Spring 2027" });
  });

  /** The member's own house, as `GET /v1/house` answers them. */
  const OWN_HOUSE: House = {
    classes: [{ id: "class-fall", name: "Fall 2026" }],
    members: [
      {
        id: "m-2",
        user_id: "u-2",
        display_name: "Jordan Reyes",
        first_name: "Jordan",
        last_name: "Reyes",
        avatar_url: "https://storage.example/signed/jr?token=short",
        pledge_class_id: "class-fall",
        fraternal_position: null,
        joined_at: RECENT,
      },
      {
        id: "m-1",
        user_id: "u-1",
        display_name: "Elias Brandt",
        first_name: "Elias",
        last_name: "Brandt",
        avatar_url: null,
        pledge_class_id: "class-fall",
        fraternal_position: null,
        joined_at: RECENT,
      },
    ],
    invited_pending: 1,
    viewer_member_id: "m-2",
  } as House;

  it.each(["live", "expired", "used"] as const)(
    "already-member on a %s link draws their own house: their window lit, with counts",
    (state) => {
      const invite = joinInviteFrom(
        card({ state, house: state === "live" ? house() : null }),
        { viewerMemberId: "m-2", ownHouse: OWN_HOUSE, now: NOW },
      );
      expect(invite.case).toBe("already-member");
      expect(invite.state).toBe(state);
      expect(invite.houseState).toBe("lit");
      expect(invite.house).toMatchObject({ home: 2, total: 3, yours: "home" });
      expect(invite.mine).toEqual({ joinedAt: RECENT, className: "Fall 2026" });
    },
  );

  it("already-member on a dead link without their house is grey", () => {
    const dead = joinInviteFrom(card({ state: "expired", house: null }), {
      viewerMemberId: "m-2",
      now: NOW,
    });
    expect(dead.case).toBe("already-member");
    expect(dead.houseState).toBe("greyed");
    expect(dead.house).toBeNull();
  });

  it("months-later: the newest class moved in long ago, with its line", () => {
    const invite = joinInviteFrom(card({ house: house(LONG_AGO, LONG_AGO) }), {
      now: NOW,
    });
    expect(invite.case).toBe("months-later");
    expect(invite.newestClass).toEqual({
      name: "Spring 2027",
      movedIn: 2,
      of: 4,
    });
  });

  it("live, not months-later, when only an older class moved in long ago", () => {
    // An established chapter (Fall 2026 long ago) whose newest class is
    // moving in now: the live line, "N of M are home".
    const invite = joinInviteFrom(card({ house: house(LONG_AGO, RECENT) }), {
      now: NOW,
    });
    expect(invite.case).toBe("live");
    expect(invitePanelLine(invite)).toMatch(/ are home\./);
  });

  it("a live link whose house could not be read draws the empty house", () => {
    const invite = joinInviteFrom(card({ house: null }), { now: NOW });
    expect(invite.case).toBe("live");
    expect(invite.houseState).toBe("empty");
    expect(invite.house).toBeNull();
  });
});

describe("inviteSharerName", () => {
  it("is a first name and a last initial, never more", () => {
    expect(inviteSharerName(MARCUS)).toBe("Marcus H.");
    expect(inviteSharerName({ ...MARCUS, last_initial: null })).toBe("Marcus");
    expect(inviteSharerName({ ...MARCUS, first_name: null })).toBeNull();
    expect(inviteSharerName(null)).toBeNull();
  });
});

describe("arrivedHouse", () => {
  const now = new Date("2026-11-30T20:00:00Z");
  it("keeps your window until you join, then lights it", () => {
    const joinInvite = joinInviteFrom(card(), { now });
    expect(arrivedHouse(joinInvite, false)).toEqual({
      counts: { home: 3, total: 5, yours: "seat" },
      state: "lit",
    });
    expect(arrivedHouse(joinInvite, true)).toEqual({
      counts: { home: 4, total: 5, yours: "home" },
      state: "arriving",
    });
  });

  it("keeps a dead link grey, and a member's own house lit", () => {
    const dead = joinInviteFrom(card({ state: "expired", house: null }), {
      now,
    });
    expect(arrivedHouse(dead, true).state).toBe("greyed");
    const member = joinInviteFrom(card(), { now, viewerMemberId: "m-1" });
    expect(arrivedHouse(member, true).state).toBe("lit");
  });
});

describe("invitePanelLine", () => {
  it("counts who is home on a live link, and says nothing on a dead one", () => {
    const live = joinInviteFrom(card(), {});
    expect(invitePanelLine(live)).toMatch(
      / are home\. Your room is by the door\.$/,
    );
    const dead = joinInviteFrom(card({ state: "expired", house: null }), {});
    expect(invitePanelLine(dead)).toBeNull();
  });
});

describe("the heading's words (#8792)", () => {
  const SENT = "2026-11-08T12:00:00.000Z";
  const invite = (state: "live" | "expired", sharer: InviteSharer | null) => ({
    chapter_name: "Northfield",
    university: "State University",
    member_count: 47,
    sent_at: SENT,
    state,
    sharer,
    house: state === "live" ? house() : null,
  });
  const words = (
    card: ReturnType<typeof invite>,
    viewerMemberId: string | null = null,
  ) =>
    inviteHeadingWords(
      card,
      joinInviteFrom(card, { now: NOW, viewerMemberId }),
      "Jordan",
    );

  it("says who saved the seat, over the chapter and its school", () => {
    expect(words(invite("live", MARCUS))).toEqual({
      eyebrow: JOIN_WORDS.eyebrow("Northfield", "State University"),
      title: JOIN_WORDS.liveTitle("Marcus H."),
      faced: true,
      line: JOIN_WORDS.sharerLine("Marcus H.", "Treasurer", SENT),
    });
  });

  it("lets the chapter speak for a link nobody shared", () => {
    expect(words(invite("live", null))).toMatchObject({
      title: JOIN_WORDS.noSharerTitle,
      faced: true,
      line: JOIN_WORDS.chapterLine("Northfield", 47),
    });
  });

  it("names who sent a dead link, or the chapter when nobody did", () => {
    expect(words(invite("expired", MARCUS))).toMatchObject({
      title: JOIN_WORDS.expiredTitle,
      faced: true,
      line: JOIN_WORDS.expiredSharerLine("Marcus H.", SENT),
    });
    expect(words(invite("expired", null)).line).toBe(
      JOIN_WORDS.chapterLine("Northfield", 47),
    );
  });

  it("greets a member by name with no face, and with when they moved in", () => {
    expect(words(invite("live", MARCUS), "m-1")).toMatchObject({
      title: JOIN_WORDS.memberTitle("Jordan"),
      faced: false,
      line: JOIN_WORDS.memberLine(RECENT, "Fall 2026"),
    });
    expect(words(invite("expired", MARCUS), "m-1").line).toBe("Northfield");
  });
});
