/**
 * The invite a joiner opens, as the join flow draws it (Cutover 4.2, #6560;
 * boards `M-Join`, `N-InviteStates` and the "Jordan joining" lane of
 * `O-Paths` in `spec/ui/reference/onboarding/`). Pure, so web's
 * `apps/web/frapp/onboarding/join/` and the phone's
 * `apps/mobile/frapp/onboarding/join/` tell the same case from the same card.
 *
 * It reads `POST /v1/invites/details` (`useInviteDetails`): the card's facts,
 * who saved the visitor a seat (`sharer`, a first name and an initial), and,
 * for a live link only, the house with its members' faces (`house`). A dead
 * link has no house, so it draws the greyed outline with no counts and no
 * faces.
 */
import type { components } from "@repo/api-sdk";
import { JOIN_WORDS } from "@repo/validation";
import {
  blueprintHouseInput,
  type HouseInput,
  type HouseResident,
  type HouseState,
} from "./house-layout";
import type { InviteDetails, InviteLinkState } from "./invite-card";
import { houseInputFrom, type House } from "./use-house";

/** Who saved the visitor a seat: never a full name before sign-in. */
export type InviteSharer = components["schemas"]["InviteSharerDto"];
/** The house on a live invite's card: faces and initials, no names. */
export type InviteHouse = components["schemas"]["InviteHouseDto"];

/**
 * Which invite the join flow is showing (`N-InviteStates`):
 *
 * - `live`: "<Sharer> saved you a seat", the house lit.
 * - `no-sharer`: a live link nobody shared, or whose sharer has left: the
 *   chapter's mark speaks instead.
 * - `months-later`: a live link into a house whose newest class moved in
 *   long ago: that class's line ("Spring 2027 class · 3 of 5 have moved in").
 * - `expired`: any link that doesn't work (`state` says which), drawn grey
 *   with no counts and no faces; "Text <sharer>" asks for a new one.
 * - `already-member`: the signed-in visitor is already in the chapter: their
 *   room lit, "Open <chapter>", never a second sign-in. Drawn from their own
 *   house (`ownHouse`) when the caller has it, so a dead link still shows it.
 */
export type JoinInviteCase =
  | "live"
  | "no-sharer"
  | "months-later"
  | "expired"
  | "already-member";

/**
 * How long ago the newest class's first member moved in before a joiner
 * counts as joining "months later": two months, past a whole rush. Derived,
 * not a board's number.
 */
export const MONTHS_LATER_DAYS = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

export type JoinInvite = {
  case: JoinInviteCase;
  /** The link's own state, so a dead card can say which way it died. */
  state: InviteLinkState;
  sharer: InviteSharer | null;
  /** "Marcus H.", or "Marcus" for a one-word name; null with no sharer. */
  sharerName: string | null;
  /** What the House component takes (`layoutHouse`). */
  house: HouseInput;
  /** How the house rests once it has drawn itself. */
  houseState: HouseState;
  /**
   * "N of M are home": who has moved in, of everyone the house holds (the
   * members, and one dark room per invite still waiting). Null on a dead
   * link, which shows no counts.
   */
  home: { home: number; of: number } | null;
  /**
   * The newest class with anyone in it, for `months-later`'s line: how many
   * of it have moved in, of those plus the invites still waiting. Null on a
   * dead link or a house with no classes.
   */
  newestClass: { name: string; movedIn: number; of: number } | null;
};

/** "Marcus H.": the most of a name the card shows before sign-in. */
export function inviteSharerName(sharer: InviteSharer | null): string | null {
  const first = sharer?.first_name?.trim();
  if (!first) return null;
  const initial = sharer?.last_initial?.trim();
  return initial ? `${first} ${initial}.` : first;
}

/**
 * A room from the card's house. The card sends initials, not names, so the
 * resident's `name` is the initials spaced out, which the face draws back
 * as the same letters (`faceInitials`: the first letter of each word).
 */
export function inviteResidentOf(
  room: InviteHouse["members"][number],
): HouseResident {
  return {
    id: room.id,
    name: room.initials ? Array.from(room.initials).join(" ") : null,
    photo: room.avatar_url,
    classId: room.pledge_class_id,
    joinedAt: room.joined_at,
  };
}

/** What the class reads need of a house: the card's, or the member's own. */
type ClassedHouse = {
  classes: readonly { id: string; name: string }[];
  members: readonly { pledge_class_id: string | null; joined_at: string }[];
  invited_pending: number;
};

/** The newest class with anyone in it, and its members. */
function newestFilledClass(house: ClassedHouse) {
  for (let index = house.classes.length - 1; index >= 0; index -= 1) {
    const klass = house.classes[index]!;
    const rooms = house.members.filter(
      (room) => room.pledge_class_id === klass.id,
    );
    if (rooms.length > 0) return { klass, rooms };
  }
  return null;
}

function newestClassOf(house: ClassedHouse): JoinInvite["newestClass"] {
  const newest = newestFilledClass(house);
  if (!newest) return null;
  const movedIn = newest.rooms.length;
  return {
    name: newest.klass.name,
    movedIn,
    // An approximation: the invites still waiting are the chapter's, not
    // this class's, because an invite carries no class. They're counted here
    // since a joiner most likely lands in the newest class.
    of: movedIn + house.invited_pending,
  };
}

/**
 * Whether the joiner comes "months later": the newest class's first member
 * moved in `MONTHS_LATER_DAYS` or more ago. The newest class, not the
 * chapter's oldest member, or every established chapter would read as months
 * later and the live line ("N of M are home") would never show.
 */
function filledLongAgo(house: ClassedHouse, now: Date): boolean {
  const times = (newestFilledClass(house)?.rooms ?? [])
    .map((room) => Date.parse(room.joined_at))
    .filter(Number.isFinite);
  if (times.length === 0) return false;
  return now.getTime() - Math.min(...times) >= MONTHS_LATER_DAYS * DAY_MS;
}

/**
 * The join flow's invite case from the card (`useInviteDetails`), plus the
 * house to draw. `viewerMemberId` is the signed-in visitor's membership in
 * the card's chapter (`details.chapter_id`), when they already have one:
 * that is the already-member case, with their own room lit. `ownHouse` is
 * that member's own house (`useHouse`, `GET /v1/house`): given, the
 * already-member case draws from it, lit with their room and its counts,
 * whatever the link's state; without it, from the card. Everyone else gets
 * a seat by the door on the unlabelled floor, since an invite carries no
 * class.
 */
export function joinInviteFrom(
  details: Pick<InviteDetails, "state" | "sharer" | "house">,
  options: {
    viewerMemberId?: string | null;
    ownHouse?: House | null;
    now?: Date;
  } = {},
): JoinInvite {
  const now = options.now ?? new Date();
  const viewerMemberId = options.viewerMemberId ?? null;
  const live = details.state === "live";
  const sharer = details.sharer;
  const ownHouse = viewerMemberId ? (options.ownHouse ?? null) : null;
  if (viewerMemberId && ownHouse) {
    return {
      case: "already-member",
      state: details.state,
      sharer,
      sharerName: inviteSharerName(sharer),
      house: houseInputFrom(ownHouse, {
        viewer: { memberId: viewerMemberId },
      }),
      houseState: "lit",
      home: {
        home: ownHouse.members.length,
        of: ownHouse.members.length + ownHouse.invited_pending,
      },
      newestClass: newestClassOf(ownHouse),
    };
  }
  const house = live ? details.house : null;

  const input: HouseInput = house
    ? {
        classes: house.classes,
        residents: house.members.map(inviteResidentOf),
        invitedPending: house.invited_pending,
        viewer: viewerMemberId
          ? { memberId: viewerMemberId }
          : { seatClassId: null },
        seenAt: null,
      }
    : // No faces and no counts: the outline alone.
      {
        ...blueprintHouseInput(),
        viewer: viewerMemberId ? null : { seatClassId: null },
      };

  const kind: JoinInviteCase = viewerMemberId
    ? "already-member"
    : !live
      ? "expired"
      : !sharer
        ? "no-sharer"
        : house && filledLongAgo(house, now)
          ? "months-later"
          : "live";

  return {
    case: kind,
    state: details.state,
    sharer,
    sharerName: inviteSharerName(sharer),
    house: input,
    houseState: house ? "lit" : live ? "outline" : "greyed",
    home: house
      ? {
          home: house.members.length,
          of: house.members.length + house.invited_pending,
        }
      : null,
    newestClass: house ? newestClassOf(house) : null,
  };
}

/**
 * The house the invite draws, or, once joined, with your face in your room
 * (`arriving`: the ring and the count turning over). Web's and the phone's
 * join flows both draw it from here. `me` is `GET /v1/users/me` once the
 * join has landed, else null.
 */
export function arrivedHouse(
  joinInvite: JoinInvite,
  me: unknown,
  now: Date = new Date(),
): { input: HouseInput; state: HouseState } {
  const live = joinInvite.houseState === "lit";
  if (!me || !live) {
    return {
      input: joinInvite.house,
      state:
        joinInvite.case === "already-member" || !live
          ? joinInvite.houseState
          : "building",
    };
  }
  const user = me as {
    id?: string;
    display_name?: string | null;
    avatar_url?: string | null;
  };
  const you = "you";
  return {
    input: {
      ...joinInvite.house,
      residents: [
        ...joinInvite.house.residents,
        {
          id: you,
          name: user.display_name ?? null,
          photo: user.avatar_url ?? null,
          classId: null,
          joinedAt: now.toISOString(),
          userId: user.id ?? null,
        },
      ],
      viewer: { memberId: you },
    },
    state: "arriving",
  };
}

/** The line over the ways in, by case: the newest class months later, else the count. */
export function invitePanelLine(joinInvite: JoinInvite): string | null {
  if (joinInvite.case === "months-later" && joinInvite.newestClass) {
    const { name, movedIn, of } = joinInvite.newestClass;
    return JOIN_WORDS.classLine(name, movedIn, of);
  }
  const counts = joinInvite.home;
  return counts ? JOIN_WORDS.homeLine(counts.home, counts.of) : null;
}
