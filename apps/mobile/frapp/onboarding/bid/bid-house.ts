import {
  blueprintHouseInput,
  type HouseInput,
  type HouseResident,
  type HouseState,
} from "@repo/hooks/house-layout";
import type { BidPreview } from "@repo/hooks";

/** A bid as the page draws it: the link's preview, or one of the account's own bids. */
export type BidCard = Pick<
  BidPreview,
  | "status"
  | "chapter"
  | "first_name"
  | "class"
  | "class_yes"
  | "class_out"
  | "house"
  | "extended_by"
  | "masked_email"
  | "expires_at"
>;

type Room = NonNullable<BidPreview["house"]>["members"][number];

/**
 * A room from the bid's house. Like the invite card's (`joinInviteFrom` in
 * `@repo/hooks`), it sends initials, not names: the face draws the same
 * letters back from them spaced out.
 */
function residentOf(room: Room): HouseResident {
  return {
    id: room.id,
    name: room.initials ? Array.from(room.initials).join(" ") : null,
    photo: room.avatar_url,
    classId: room.pledge_class_id,
    joinedAt: room.joined_at,
  };
}

/** The account that has just said yes, for its face in its room. */
export type BidYou = {
  id?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
};

/**
 * The house a bid draws (`M-Bid` 2 and 3, `N-BidStates`; Cutover 4.3,
 * #6561), from the same layout as every house (`layoutHouse`):
 *
 * - Open: the house with a ground floor for the bid's class, the classmates
 *   who said yes lit, and your room kept by the door, outlined in the
 *   chapter's colour (the seat). The lights come on (`building`).
 * - Joined (`you` given): your face in your room, with its ring
 *   (`arriving`).
 * - Closed, or no house sent (the API sends one only while the bid is open
 *   or accepted): the greyed outline, your room dashed and no longer
 *   glowing, no counts and no faces.
 *
 * The board draws the class's bids still out as dashed rooms on its floor;
 * the layout has no such room yet (its dark rooms are invites waiting, on
 * the unlabelled floor), so they are left out rather than drawn as invites.
 */
export function bidHouse(
  bid: BidCard,
  you: BidYou | null = null,
  now: Date = new Date(),
): { input: HouseInput; state: HouseState } {
  const house = bid.status === "open" || you ? bid.house : null;
  const classId = bid.class?.id ?? null;
  if (!house) {
    return {
      input: { ...blueprintHouseInput(), viewer: { seatClassId: null } },
      state: "greyed",
    };
  }
  const classes =
    bid.class && !house.classes.some((klass) => klass.id === bid.class?.id)
      ? [...house.classes, { id: bid.class.id, name: bid.class.name }]
      : house.classes;
  const residents = house.members.map(residentOf);
  if (you) {
    const mine = "you";
    return {
      input: {
        classes,
        residents: [
          ...residents,
          {
            id: mine,
            name: you.display_name ?? bid.first_name ?? null,
            photo: you.avatar_url ?? null,
            classId,
            joinedAt: now.toISOString(),
            userId: you.id ?? null,
          },
        ],
        invitedPending: house.invited_pending,
        viewer: { memberId: mine },
        seenAt: null,
      },
      state: "arriving",
    };
  }
  return {
    input: {
      classes,
      residents,
      invitedPending: house.invited_pending,
      viewer: { seatClassId: classId },
      seenAt: null,
    },
    state: "building",
  };
}

/**
 * "Dev P., Recruitment chair": who extended it, never a full name before
 * sign-in. Null when the bid names nobody.
 */
export function bidExtenderName(
  bid: Pick<BidCard, "extended_by">,
): string | null {
  const first = bid.extended_by?.first_name?.trim();
  if (!first) return null;
  const initial = bid.extended_by?.last_initial?.trim();
  return initial ? `${first} ${initial}.` : first;
}

/**
 * A class's own channel name, as the API names it when a bid's first yes
 * makes it (`classChannelName` in `bid-welcome.service.ts`): "Spring 2027"
 * becomes "spring-2027". The accept result carries no channel id, so the
 * welcome finds the class's channel by this name.
 * TODO(#6561): share one copy from `@repo/validation` with the API.
 */
export function classChannelName(className: string): string {
  const slug = className
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
  return slug || "new-class";
}
