/**
 * The invite a joiner opens, as the join flow draws it (Cutover 4.2, #6560;
 * boards `M-Join`, `N-InviteStates` and the "Jordan joining" lane of
 * `O-Paths` in `spec/ui/reference/onboarding/`). Pure, so web's
 * `apps/web/frapp/onboarding/join/` and the phone's
 * `apps/mobile/frapp/onboarding/join/` tell the same case from the same card.
 *
 * It reads `POST /v1/invites/details` (`useInviteDetails`): the card's facts,
 * who saved the visitor a seat (`sharer`, a first name and an initial), and,
 * for a live link only, who is in the house (`house`). A dead link has none,
 * so its house is drawn grey, with no counts.
 */
import type { components } from "@repo/api-sdk";
import { JOIN_WORDS } from "@repo/validation";
import {
  seatCounts,
  type HouseCounts,
  type HouseState,
} from "@repo/validation/house";
import type { InviteDetails, InviteLinkState } from "./invite-card";
import { houseCountsFrom, type House } from "./use-house";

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
 *   with no counts; "Text <sharer>" asks for a new one.
 * - `already-member`: the signed-in visitor is already in the chapter: their
 *   window lit, "Open <chapter>", never a second sign-in. Drawn from their own
 *   house (`ownHouse`) when the caller has it, so a dead link still shows it.
 */
export type JoinInviteCase =
  "live" | "no-sharer" | "months-later" | "expired" | "already-member";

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
  /**
   * Who is home, of everyone there is a place for: what the house is lit
   * from, and "30 of 47 are home". Null on a dead link, which shows no counts.
   */
  house: HouseCounts | null;
  houseState: HouseState;
  /** When the visitor moved in and with which class, once they have. */
  mine: { joinedAt: string; className: string | null } | null;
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

/** What the class reads need of a house: the card's, or the member's own. */
type ClassedHouse = {
  classes: readonly { id: string; name: string }[];
  members: readonly {
    id: string;
    pledge_class_id: string | null;
    joined_at: string;
  }[];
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

/** When a member moved in, and with which class. */
function moveInOf(house: ClassedHouse, memberId: string): JoinInvite["mine"] {
  const room = house.members.find(({ id }) => id === memberId);
  if (!room) return null;
  const klass = house.classes.find(({ id }) => id === room.pledge_class_id);
  return { joinedAt: room.joined_at, className: klass?.name ?? null };
}

/**
 * The join flow's invite case from the card (`useInviteDetails`), plus the
 * house to draw. `viewerMemberId` is the signed-in visitor's membership in
 * the card's chapter (`details.chapter_id`), when they already have one:
 * that is the already-member case, with their own window lit. `ownHouse` is
 * that member's own house (`useHouse`, `GET /v1/house`): given, the
 * already-member case draws from it, whatever the link's state; without it,
 * from the card. Everyone else has the window by the door kept for them.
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
      house: { ...houseCountsFrom(ownHouse), yours: "home" },
      houseState: "lit",
      mine: moveInOf(ownHouse, viewerMemberId),
      newestClass: newestClassOf(ownHouse),
    };
  }
  const house = live ? details.house : null;
  const counts: HouseCounts | null =
    house &&
    (viewerMemberId
      ? {
          home: house.members.length,
          total: house.members.length + house.invited_pending,
          yours: "home",
        }
      : seatCounts(house));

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
    house: counts,
    houseState: house ? "lit" : live ? "empty" : "greyed",
    mine: house && viewerMemberId ? moveInOf(house, viewerMemberId) : null,
    newestClass: house ? newestClassOf(house) : null,
  };
}

/**
 * The house the invite draws, or, once `joined`, the same house with your
 * window lit (`arriving`). Web's and the phone's join flows both draw it
 * from here.
 */
export function arrivedHouse(
  joinInvite: JoinInvite,
  joined: boolean,
): { counts: HouseCounts | null; state: HouseState } {
  const { house, houseState } = joinInvite;
  return joined && house?.yours === "seat"
    ? {
        counts: { ...house, home: house.home + 1, yours: "home" },
        state: "arriving",
      }
    : { counts: house, state: houseState };
}

/** The line over the ways in, by case: the newest class months later, else the count. */
export function invitePanelLine(joinInvite: JoinInvite): string | null {
  if (joinInvite.case === "months-later" && joinInvite.newestClass) {
    const { name, movedIn, of } = joinInvite.newestClass;
    return JOIN_WORDS.classLine(name, movedIn, of);
  }
  const counts = joinInvite.house;
  return counts ? JOIN_WORDS.homeLine(counts.home, counts.total) : null;
}

/** What the heading over the house says (`InviteHeading` in both apps). */
export type InviteHeadingWords = {
  eyebrow: string;
  title: string;
  /** Your own house has no face beside its line: nobody saved you this seat. */
  faced: boolean;
  line: string;
};

/** The heading's words for each case, the same on web and the phone. */
export function inviteHeadingWords(
  invite: Pick<
    InviteDetails,
    "chapter_name" | "university" | "member_count" | "sent_at"
  >,
  joinInvite: JoinInvite,
  firstName: string | null,
): InviteHeadingWords {
  const { chapter_name: chapter, member_count: members } = invite;
  const eyebrow = JOIN_WORDS.eyebrow(chapter, invite.university);
  const { sharer, sharerName, mine } = joinInvite;
  switch (joinInvite.case) {
    case "already-member":
      return {
        eyebrow,
        title: JOIN_WORDS.memberTitle(firstName),
        faced: false,
        line: mine
          ? JOIN_WORDS.memberLine(mine.joinedAt, mine.className)
          : chapter,
      };
    case "expired":
      return {
        eyebrow,
        title: JOIN_WORDS.expiredTitle,
        faced: true,
        line: sharerName
          ? JOIN_WORDS.expiredSharerLine(sharerName, invite.sent_at)
          : JOIN_WORDS.chapterLine(chapter, members),
      };
    case "no-sharer":
      return {
        eyebrow,
        title: JOIN_WORDS.noSharerTitle,
        faced: true,
        line: JOIN_WORDS.chapterLine(chapter, members),
      };
    default:
      return {
        eyebrow,
        title: JOIN_WORDS.liveTitle(sharerName ?? chapter),
        faced: true,
        line: JOIN_WORDS.sharerLine(
          sharerName ?? chapter,
          sharer?.role_title ?? null,
          invite.sent_at,
        ),
      };
  }
}
