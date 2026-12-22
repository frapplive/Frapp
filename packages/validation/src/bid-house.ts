import type { AnonymousHouse, HouseCounts } from "./house";
import { classChannelName } from "./bid-words";

/** The fields of a bid the house needs (`BidPreviewDto`, `MyBidDto`). */
export type BidHouseFacts = {
  house: AnonymousHouse | null;
  class: { id: string; name: string } | null;
  class_yes: number;
  class_out: number;
};

const whole = (count: number) => Math.max(0, Math.floor(count));

/**
 * The house a bid draws (#6561): the members, the yeses in the bid's class
 * who haven't moved in yet, and your window kept for you by the door. Null
 * with no house (a closed bid, or a read that failed). `mineOut` says your
 * own bid is among those still out, so it isn't counted twice.
 */
export function bidHouseCounts(
  bid: BidHouseFacts,
  { mineOut = true }: { mineOut?: boolean } = {},
): HouseCounts | null {
  const { house } = bid;
  if (!house) return null;
  const moved = house.members.filter(
    (member) => bid.class !== null && member.pledge_class_id === bid.class.id,
  ).length;
  const home = house.members.length + whole(bid.class_yes - moved);
  const out = whole(bid.class_out - (mineOut ? 1 : 0));
  return {
    home,
    // One more than everyone else: you.
    total: home + out + house.invited_pending + 1,
    yours: "seat",
  };
}

/**
 * The house once your yes has landed: your window lit. The count that
 * turned over comes from the answer.
 */
export function bidArrivedCounts(
  bid: BidHouseFacts,
  answer: { class_yes?: number; class_size?: number } = {},
): HouseCounts | null {
  const yes = answer.class_yes ?? bid.class_yes + 1;
  const size = answer.class_size ?? bid.class_yes + bid.class_out;
  const before = bidHouseCounts(
    { ...bid, class_yes: whole(yes - 1), class_out: size - yes },
    { mineOut: false },
  );
  return before && { ...before, home: before.home + 1, yours: "home" };
}

/**
 * Bid night's house (the projector): the members and the yeses home, the
 * bids still out not yet. The yeses are ringed, and for the moment one comes
 * in (`newest`) it is ringed alone, so the room sees each yes land.
 */
export function bidNightCounts(
  night: {
    house: AnonymousHouse | null;
    class: { id: string; name: string } | null;
    yes: number;
    out: number;
  },
  newest: boolean,
): HouseCounts {
  const members = (night.house?.members ?? []).filter(
    (member) =>
      night.class === null || member.pledge_class_id !== night.class.id,
  ).length;
  const home = members + whole(night.yes);
  return {
    home,
    total: home + whole(night.out),
    yours: null,
    arrived: newest ? 1 : whole(night.yes),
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
