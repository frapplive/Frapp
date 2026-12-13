import {
  blueprintHouseInput,
  type HouseInput,
  type HouseResident,
} from "./house-layout";
import { classChannelName } from "@repo/validation";
import { inviteResidentOf, type InviteHouse } from "./join-invite";

/**
 * The house a bid draws (Cutover 4.3, #6561; `M-Bid` 2, `N-BidStates`): the
 * chapter's house with a new ground floor for the bid's class, where the
 * classmates who said yes are lit, the bids still out are dashed rooms
 * (`HouseResident.waiting`), and your room is outlined in the chapter's
 * colour by the door. Pure and shared, so web's bid page and the phone's bid
 * screen, the welcome after a yes, the paper bid's confirm and bid night
 * draw one floor the same way.
 */

/** The fields of a bid the house needs (`BidPreviewDto`, `MyBidDto`). */
export type BidHouseFacts = {
  house: InviteHouse | null;
  class: { id: string; name: string } | null;
  class_yes: number;
  class_out: number;
};

/** A room on the class's floor whose bid is still out: drawn dashed. */
const OUT = "bid-out:";
/** A classmate who said yes and isn't drawn as a member yet. */
const YES = "bid-yes:";
/** Your own room once you are in, before the house is read again. */
const YOU = "bid-you";

const placeholders = (
  prefix: string,
  count: number,
  classId: string | null,
  waiting: boolean,
): HouseResident[] =>
  Array.from({ length: Math.max(0, Math.floor(count)) }, (_, index) => ({
    id: `${prefix}${index}`,
    name: null,
    photo: null,
    classId,
    joinedAt: "",
    ...(waiting ? { waiting: true } : {}),
  }));

/** The chapter's classes with the bid's class as the newest, the ground floor. */
function classesWith(
  house: InviteHouse,
  klass: { id: string; name: string } | null,
) {
  if (!klass) return house.classes;
  return [
    ...house.classes.filter((each) => each.id !== klass.id),
    { id: klass.id, name: klass.name },
  ];
}

/**
 * The bid's house: the members as the invite card sends them (initials and
 * faces, no names), the class's floor, and your seat on it. `mineOut`
 * counts your own bid among those still out, so it is your outlined room and
 * not a dashed one too. With no house (a closed bid, or a read that failed)
 * it is the empty outline with your seat, which a closed bid draws greyed.
 */
export function bidHouseInput(
  bid: BidHouseFacts,
  { mineOut = true }: { mineOut?: boolean } = {},
): HouseInput {
  const house = bid.house;
  if (!house) {
    return { ...blueprintHouseInput(), viewer: { seatClassId: null } };
  }
  const classId = bid.class?.id ?? null;
  const moved = house.members.filter(
    (member) => classId !== null && member.pledge_class_id === classId,
  ).length;
  return {
    classes: classesWith(house, bid.class),
    residents: [
      ...house.members.map(inviteResidentOf),
      // Said yes and not moved in yet (a paper bid confirmed, a seat not
      // taken): lit, with no face.
      ...placeholders(YES, bid.class_yes - moved, classId, false),
      ...placeholders(OUT, bid.class_out - (mineOut ? 1 : 0), classId, true),
    ],
    invitedPending: house.invited_pending,
    viewer: { seatClassId: classId },
    seenAt: null,
  };
}

/**
 * The house once your yes has landed: your face in your room, with its ring
 * (`arriving`). The count that turned over comes from the answer.
 */
export function bidArrivedInput(
  bid: BidHouseFacts,
  you: { name: string | null; photo: string | null; userId: string | null },
  answer: { class_yes?: number; class_size?: number } = {},
  now: Date = new Date(),
): HouseInput {
  const yes = answer.class_yes ?? bid.class_yes + 1;
  const size = answer.class_size ?? bid.class_yes + bid.class_out;
  const base = bidHouseInput(
    { ...bid, class_yes: Math.max(0, yes - 1), class_out: size - yes },
    { mineOut: false },
  );
  return {
    ...base,
    residents: [
      ...base.residents,
      {
        id: YOU,
        name: you.name,
        photo: you.photo,
        classId: bid.class?.id ?? null,
        joinedAt: now.toISOString(),
        userId: you.userId,
      },
    ],
    viewer: { memberId: YOU },
  };
}

/**
 * Bid night's house (`N-BidStates`, the projector): counts only, never a
 * name or a face. The members are rooms with no faces, the class's floor
 * holds `yes` lit rooms and `out` dashed ones, and the newest yes is ringed
 * while it arrives (`newest`: its `seenAt`).
 */
export function bidNightInput(
  night: {
    house: InviteHouse | null;
    class: { id: string; name: string } | null;
    yes: number;
    out: number;
  },
  newest: boolean,
  now: number = Date.now(),
): HouseInput {
  const classId = night.class?.id ?? null;
  const members = (night.house?.members ?? []).filter(
    (member) => classId === null || member.pledge_class_id !== classId,
  );
  const yes = Math.max(0, Math.floor(night.yes));
  return {
    classes: night.house
      ? classesWith(night.house, night.class)
      : night.class
        ? [night.class]
        : [],
    residents: [
      ...members.map((member) => ({
        id: member.id,
        name: null,
        photo: null,
        classId: member.pledge_class_id,
        joinedAt: member.joined_at,
      })),
      ...Array.from({ length: yes }, (_, index) => ({
        id: `${YES}${index}`,
        name: null,
        photo: null,
        classId,
        // Only the last yes is newer than the look before it.
        joinedAt: new Date(index === yes - 1 && newest ? now : 0).toISOString(),
      })),
      ...placeholders(OUT, night.out, classId, true),
    ],
    invitedPending: 0,
    viewer: null,
    seenAt: newest ? new Date(now - 1).toISOString() : null,
  };
}

type ChannelRow = { id?: unknown; name?: unknown; is_default?: unknown };

/**
 * Where a yes to a bid ends (`M-Bid` 6): the class's own channel
 * (`# spring-2027`). The yes answers its id (`class_channel_id`); when it
 * can't (no channel was made), the class's channel is found by its name in
 * the chapter's channel list, else the chapter's default channel. Null when
 * there is none, and the app opens Chat.
 */
export function classChannelId(
  channels: unknown,
  className: string | null,
  known: string | null = null,
): string | null {
  if (known) return known;
  const rows = Array.isArray(channels) ? (channels as ChannelRow[]) : [];
  const want = className ? classChannelName(className) : null;
  const found =
    (want ? rows.find((row) => row.name === want) : undefined) ??
    rows.find((row) => row.is_default === true);
  return typeof found?.id === "string" ? found.id : null;
}
