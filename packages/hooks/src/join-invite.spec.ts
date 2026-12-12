import { describe, expect, it } from "vitest";
import { faceInitials } from "@repo/validation";
import {
  MONTHS_LATER_DAYS,
  arrivedHouse,
  invitePanelLine,
  inviteSharerName,
  joinInviteFrom,
  type InviteHouse,
  type InviteSharer,
} from "./join-invite";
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
  it("live: the sharer, the lit house with faces, and a seat by the door", () => {
    const invite = joinInviteFrom(card(), { now: NOW });

    expect(invite.case).toBe("live");
    expect(invite.sharerName).toBe("Marcus H.");
    expect(invite.houseState).toBe("lit");
    expect(invite.home).toEqual({ home: 3, of: 5 });
    expect(invite.house.viewer).toEqual({ seatClassId: null });
    expect(invite.house.invitedPending).toBe(2);
    expect(invite.house.classes).toEqual(house().classes);
    expect(invite.house.residents.map((r) => r.id)).toEqual([
      "m-1",
      "m-2",
      "m-3",
    ]);
    expect(invite.house.residents[0]).toMatchObject({
      photo: "https://storage.example/signed/eb?token=short",
      classId: "class-fall",
      joinedAt: RECENT,
    });
  });

  it("draws each room's initials back as the same letters", () => {
    const invite = joinInviteFrom(card(), { now: NOW });
    expect(invite.house.residents.map((r) => faceInitials(r.name))).toEqual([
      "EB",
      "JS",
      "TW",
    ]);
  });

  it("no-sharer: a live link nobody shared", () => {
    const invite = joinInviteFrom(card({ sharer: null }), { now: NOW });
    expect(invite.case).toBe("no-sharer");
    expect(invite.sharerName).toBeNull();
    expect(invite.houseState).toBe("lit");
  });

  it.each(["expired", "used", "off", "locked"] as const)(
    "expired: a %s link is grey, with no counts and no faces",
    (state) => {
      // Even if a house came, a dead link never draws it.
      const invite = joinInviteFrom(card({ state }), { now: NOW });
      expect(invite.case).toBe("expired");
      expect(invite.state).toBe(state);
      expect(invite.houseState).toBe("greyed");
      expect(invite.home).toBeNull();
      expect(invite.newestClass).toBeNull();
      expect(invite.house.residents.every((r) => r.photo === null)).toBe(true);
      expect(invite.house.residents.every((r) => r.name === null)).toBe(true);
      // The sharer's name stays, for "Text Marcus".
      expect(invite.sharerName).toBe("Marcus H.");
    },
  );

  it("already-member: their own room lit on a live link's house", () => {
    const live = joinInviteFrom(card(), { viewerMemberId: "m-2", now: NOW });
    expect(live.case).toBe("already-member");
    expect(live.houseState).toBe("lit");
    expect(live.house.viewer).toEqual({ memberId: "m-2" });
    expect(live.home).toEqual({ home: 3, of: 5 });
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
    "already-member on a %s link draws their own house: their room lit, with counts",
    (state) => {
      const invite = joinInviteFrom(
        card({ state, house: state === "live" ? house() : null }),
        { viewerMemberId: "m-2", ownHouse: OWN_HOUSE, now: NOW },
      );
      expect(invite.case).toBe("already-member");
      expect(invite.state).toBe(state);
      expect(invite.houseState).toBe("lit");
      expect(invite.house.viewer).toEqual({ memberId: "m-2" });
      expect(invite.house.classes).toEqual(OWN_HOUSE.classes);
      expect(invite.house.invitedPending).toBe(1);
      // Their own house, in fraternal order: Brandt before Reyes.
      expect(invite.house.residents.map((r) => r.id)).toEqual(["m-1", "m-2"]);
      expect(invite.house.residents[1]).toMatchObject({
        name: "Jordan Reyes",
        photo: "https://storage.example/signed/jr?token=short",
      });
      expect(invite.home).toEqual({ home: 2, of: 3 });
    },
  );

  it("already-member on a dead link without their house falls back to the outline", () => {
    const dead = joinInviteFrom(card({ state: "expired", house: null }), {
      viewerMemberId: "m-2",
      now: NOW,
    });
    expect(dead.case).toBe("already-member");
    expect(dead.houseState).toBe("greyed");
    expect(dead.home).toBeNull();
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

  it("a live link whose house could not be read draws the outline", () => {
    const invite = joinInviteFrom(card({ house: null }), { now: NOW });
    expect(invite.case).toBe("live");
    expect(invite.houseState).toBe("outline");
    expect(invite.home).toBeNull();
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
  it("draws the house building until the join lands, and your face once it has", () => {
    const joinInvite = joinInviteFrom(card(), { now });
    expect(arrivedHouse(joinInvite, null).state).toBe("building");
    const arrived = arrivedHouse(
      joinInvite,
      { id: "u-jordan", display_name: "Jordan Reyes", avatar_url: null },
      now,
    );
    expect(arrived.state).toBe("arriving");
    expect(arrived.input.viewer).toEqual({ memberId: "you" });
    expect(arrived.input.residents.at(-1)).toMatchObject({
      id: "you",
      name: "Jordan Reyes",
      userId: "u-jordan",
      joinedAt: now.toISOString(),
    });
  });

  it("keeps a dead link grey, and a member's own house lit", () => {
    const dead = joinInviteFrom(card({ state: "expired", house: null }), { now });
    expect(arrivedHouse(dead, { id: "u" }).state).toBe("greyed");
    const member = joinInviteFrom(card(), { now, viewerMemberId: "m-1" });
    expect(arrivedHouse(member, null).state).toBe("lit");
  });
});

describe("invitePanelLine", () => {
  it("counts who is home on a live link, and says nothing on a dead one", () => {
    const live = joinInviteFrom(card(), {});
    expect(invitePanelLine(live)).toMatch(/ are home\. Your room is by the door\.$/);
    const dead = joinInviteFrom(card({ state: "expired", house: null }), {});
    expect(invitePanelLine(dead)).toBeNull();
  });
});
