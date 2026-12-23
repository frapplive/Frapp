/**
 * The chapter recruitment pipeline's shared rules (#5924,
 * `spec/behavior/rush.md` § Pipeline): the six fixed stage categories and
 * their default stages, the reasons a candidate can be closed with, and the
 * limits the API enforces and the clients check before they send.
 *
 * A chapter renames, adds, reorders and hides its own stages, but each one
 * stays in a fixed category, and anything automatic (where a new candidate
 * lands) goes by category, never by a stage's name.
 */

export const RUSH_STAGE_CATEGORIES = [
  "new",
  "contacted",
  "met",
  "engaged",
  "bid_ready",
  "closed",
] as const;

export type RushStageCategory = (typeof RUSH_STAGE_CATEGORIES)[number];

/** Each category's plain name, for a stage editor's category picker. */
export const RUSH_STAGE_CATEGORY_LABELS: Record<RushStageCategory, string> = {
  new: "New",
  contacted: "Contacted",
  met: "Met",
  engaged: "Engaged",
  bid_ready: "Bid ready",
  closed: "Closed",
};

/**
 * The stages every chapter starts with, one per category, in order. A default
 * stage's key is its category's, so a candidate row that predates stages
 * (`stage = 'new'`) already sits in the right one.
 */
export const DEFAULT_RUSH_STAGES: readonly {
  key: string;
  label: string;
  category: RushStageCategory;
}[] = RUSH_STAGE_CATEGORIES.map((category) => ({
  key: category,
  label: RUSH_STAGE_CATEGORY_LABELS[category],
  category,
}));

/** Categories that must always keep at least one visible stage. */
export const RUSH_REQUIRED_VISIBLE_CATEGORIES: readonly RushStageCategory[] = [
  "new",
  "closed",
];

/** Reasons a member picks when closing a candidate by hand. */
export const RUSH_MANUAL_CLOSED_REASONS = [
  "not_interested",
  "not_eligible",
  "chapter_passed",
  "no_response",
] as const;

/** Reasons only the system sets. */
export const RUSH_AUTOMATIC_CLOSED_REASONS = [
  "accepted_elsewhere",
  "withdrew",
  "deleted_info",
] as const;

export type RushManualClosedReason =
  (typeof RUSH_MANUAL_CLOSED_REASONS)[number];
export type RushClosedReason =
  RushManualClosedReason | (typeof RUSH_AUTOMATIC_CLOSED_REASONS)[number];

export const RUSH_CLOSED_REASONS: readonly RushClosedReason[] = [
  ...RUSH_MANUAL_CLOSED_REASONS,
  ...RUSH_AUTOMATIC_CLOSED_REASONS,
];

export const RUSH_CLOSED_REASON_LABELS: Record<RushClosedReason, string> = {
  not_interested: "Not interested",
  not_eligible: "Not eligible",
  chapter_passed: "Chapter passed",
  no_response: "No response",
  accepted_elsewhere: "Accepted elsewhere",
  withdrew: "Withdrew",
  deleted_info: "Deleted their information",
};

export function isRushManualClosedReason(
  value: unknown,
): value is RushManualClosedReason {
  return (
    typeof value === "string" &&
    (RUSH_MANUAL_CLOSED_REASONS as readonly string[]).includes(value)
  );
}

export const RUSH_RATING_MIN = 1;
export const RUSH_RATING_MAX = 5;
export const RUSH_STAGE_LABEL_MAX = 40;
export const RUSH_STAGES_MAX = 30;
export const RUSH_TAG_LABEL_MAX = 40;
export const RUSH_TAGS_MAX = 100;
export const RUSH_NOTE_MAX = 4000;

export function isRushStageCategory(
  value: unknown,
): value is RushStageCategory {
  return (
    typeof value === "string" &&
    (RUSH_STAGE_CATEGORIES as readonly string[]).includes(value)
  );
}

export interface RushStageLike {
  key: string;
  label: string;
  category: RushStageCategory;
  hidden: boolean;
}

/**
 * Stages in the order a board draws them: by category first, then the
 * chapter's own order inside it. A stage never leaves its category, so a
 * chapter's order only matters within one.
 */
export function sortRushStages<
  T extends { category: RushStageCategory; position: number },
>(stages: readonly T[]): T[] {
  return [...stages].sort(
    (a, b) =>
      RUSH_STAGE_CATEGORIES.indexOf(a.category) -
        RUSH_STAGE_CATEGORIES.indexOf(b.category) || a.position - b.position,
  );
}

/**
 * The first visible stage in a category, which is where an automatic move
 * lands; `undefined` when every stage in it is hidden, and the move is
 * skipped.
 */
export function firstVisibleRushStage<
  T extends { category: RushStageCategory; position: number; hidden: boolean },
>(stages: readonly T[], category: RushStageCategory): T | undefined {
  return sortRushStages(stages).find(
    (stage) => stage.category === category && !stage.hidden,
  );
}

/** Where Reopen puts a closed prospect: the first visible working stage. */
export function rushReopenStage<
  T extends { category: RushStageCategory; position: number; hidden: boolean },
>(stages: readonly T[]): T | undefined {
  return sortRushStages(stages).find(
    (stage) => stage.category !== "closed" && !stage.hidden,
  );
}

/** Where a bid given puts a closed prospect: Bid ready, or where Reopen does. */
export function rushBidGivenStage<
  T extends { category: RushStageCategory; position: number; hidden: boolean },
>(stages: readonly T[]): T | undefined {
  return firstVisibleRushStage(stages, "bid_ready") ?? rushReopenStage(stages);
}

/**
 * Why a chapter's edited stage list can't be saved, in words for the editor,
 * or `null` when it can. The API runs the same check.
 */
export function rushStagesProblem(
  stages: readonly Pick<RushStageLike, "label" | "category" | "hidden">[],
): string | null {
  if (stages.length === 0) return "Add at least one stage.";
  if (stages.length > RUSH_STAGES_MAX) {
    return `A chapter can have up to ${RUSH_STAGES_MAX} stages.`;
  }
  const seen = new Set<string>();
  for (const stage of stages) {
    if (!isRushStageCategory(stage.category)) {
      return "Each stage needs a category.";
    }
    const label = stage.label.trim();
    if (label.length === 0) return "Give every stage a name.";
    if (label.length > RUSH_STAGE_LABEL_MAX) {
      return `Stage names can be up to ${RUSH_STAGE_LABEL_MAX} characters.`;
    }
    const key = label.toLowerCase();
    if (seen.has(key)) return `Two stages are named "${label}".`;
    seen.add(key);
  }
  for (const category of RUSH_REQUIRED_VISIBLE_CATEGORIES) {
    if (!stages.some((s) => s.category === category && !s.hidden)) {
      return `${RUSH_STAGE_CATEGORY_LABELS[category]} needs at least one stage that isn't hidden.`;
    }
  }
  return null;
}

/** An average rating as it is shown: to one decimal. */
const shownAverage = (average: number) => Math.round(average * 10) / 10;

/** "3.7" for an average rating, one decimal, no trailing ".0" for whole numbers. */
export function formatRushRatingAverage(average: number): string {
  const shown = shownAverage(average);
  return Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
}

/**
 * How many whole stars are lit beside that figure. It goes by the figure, not
 * the average behind it: 4.96 reads "5", so all five are.
 */
export function rushRatingStars(average: number): number {
  return Math.floor(shownAverage(average));
}

/** "1 rating", "6 ratings": how many an average is from. */
export function formatRushRatingCount(count: number): string {
  return count === 1 ? "1 rating" : `${count} ratings`;
}

// ── Contacts, owner, follow-ups and the stale alert (#5934) ─────────────────

/** How a member reached a prospect, for a logged contact. */
export const RUSH_CONTACT_KINDS = [
  "text",
  "call",
  "in_person",
  "social_dm",
  "email",
  "event",
] as const;

export type RushContactKind = (typeof RUSH_CONTACT_KINDS)[number];

/** Each kind as a button reads: what the member did. */
export const RUSH_CONTACT_KIND_LABELS: Record<RushContactKind, string> = {
  text: "Text",
  call: "Call",
  in_person: "In person",
  social_dm: "Social DM",
  email: "Email",
  event: "At an event",
};

/** Each kind as a history line reads: "Texted · November 18 · by Chris". */
export const RUSH_CONTACT_KIND_PAST: Record<RushContactKind, string> = {
  text: "Texted",
  call: "Called",
  in_person: "Met in person",
  social_dm: "Messaged on social",
  email: "Emailed",
  event: "Saw at an event",
};

export function isRushContactKind(value: unknown): value is RushContactKind {
  return (
    typeof value === "string" &&
    (RUSH_CONTACT_KINDS as readonly string[]).includes(value)
  );
}

export const RUSH_CONTACT_NOTE_MAX = 500;
export const RUSH_FOLLOW_UP_NOTE_MAX = 120;
/** How far back a contact may be dated. A season is shorter than this. */
export const RUSH_CONTACT_LOOKBACK_DAYS = 120;
/** How far ahead a follow-up may be set. */
export const RUSH_FOLLOW_UP_AHEAD_DAYS = 180;
/**
 * A chapter's stale days when it set none. `morning_work_pending`
 * (`20261202204747_wake_api_for_morning_reminders.sql`) copies it; change both together.
 */
export const RUSH_STALE_DAYS_DEFAULT = 7;
export const RUSH_STALE_DAYS_MIN = 1;
export const RUSH_STALE_DAYS_MAX = 60;

/** A `YYYY-MM-DD` day moved by whole days. */
export function shiftRushDayKey(day: string, days: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const at = new Date(Date.UTC(y!, m! - 1, d! + days));
  return at.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`, both `YYYY-MM-DD`. */
export function rushDaysBetween(from: string, to: string): number {
  const ms = (day: string) => {
    const [y, m, d] = day.split("-").map(Number);
    return Date.UTC(y!, m! - 1, d!);
  };
  return Math.round((ms(to) - ms(from)) / 86_400_000);
}

interface RushWorkLike {
  closed_reason: string | null;
  /** Someone who joined has no work left, as a closed prospect has none. */
  bid_state: string;
  created_at: string;
  last_contact_on: string | null;
  follow_up_on: string | null;
}

/**
 * Whether the work on a prospect is still open: not closed, and not joined.
 * Nothing asks anyone to follow up someone who already joined.
 */
export function isRushWorkOpen(
  candidate: Pick<RushWorkLike, "closed_reason" | "bid_state">,
): boolean {
  return candidate.closed_reason == null && candidate.bid_state !== "accepted";
}

/**
 * The day an open prospect goes stale: `staleDays` after their last logged
 * contact, or after they were added when nobody has logged one. `null` for a
 * closed or joined prospect, which never goes stale. The API's morning sweep
 * and both clients read this one rule.
 */
export function rushStaleOn(
  candidate: Omit<RushWorkLike, "follow_up_on">,
  staleDays: number,
): string | null {
  if (!isRushWorkOpen(candidate)) return null;
  const base = candidate.last_contact_on ?? candidate.created_at.slice(0, 10);
  return shiftRushDayKey(base, staleDays);
}

/** "Needs follow-up": open, and nobody has logged a contact for too long. */
export function isRushCandidateStale(
  candidate: Omit<RushWorkLike, "follow_up_on">,
  staleDays: number,
  today: string,
): boolean {
  const on = rushStaleOn(candidate, staleDays);
  return on !== null && on <= today;
}

/** A follow-up due today or already past, on an open prospect. */
export function isRushFollowUpDue(
  candidate: Pick<RushWorkLike, "closed_reason" | "bid_state" | "follow_up_on">,
  today: string,
): boolean {
  return (
    isRushWorkOpen(candidate) &&
    candidate.follow_up_on != null &&
    candidate.follow_up_on <= today
  );
}

/**
 * Whether a prospect belongs under the phone list's **Follow up** chip for
 * `viewerId`: a follow-up of theirs is due, or a prospect they own needs one.
 */
export function isRushFollowUpForViewer(
  candidate: RushWorkLike & {
    owner_id: string | null;
    follow_up_user_id: string | null;
  },
  viewerId: string,
  staleDays: number,
  today: string,
): boolean {
  if (
    candidate.follow_up_user_id === viewerId &&
    isRushFollowUpDue(candidate, today)
  ) {
    return true;
  }
  return (
    candidate.owner_id === viewerId &&
    isRushCandidateStale(candidate, staleDays, today)
  );
}

const WEEKDAYS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

/**
 * A recruitment day as the screens say it, relative to `today`, written out
 * as every date is (writing.md § 5a; no "Thu", no "Nov 3"): "Today",
 * "Yesterday", "Tomorrow", the weekday within the coming week ("Thursday"),
 * else "November 3", with the year only when it differs. A past day is never
 * a weekday, so an overdue follow-up can't read like next week's, as
 * `@repo/formatting`'s `formatDayHeading` does.
 */
export function formatRushDay(day: string, today: string): string {
  const diff = rushDaysBetween(today, day);
  if (diff === 0) return "Today";
  if (diff === -1) return "Yesterday";
  if (diff === 1) return "Tomorrow";
  const [y, m, d] = day.split("-").map(Number);
  const at = new Date(Date.UTC(y!, m! - 1, d!));
  // A weekday only ahead: a past one would read the same as next week's.
  if (diff > 1 && diff < 7) return WEEKDAYS[at.getUTCDay()]!;
  const monthDay = `${MONTHS[at.getUTCMonth()]} ${at.getUTCDate()}`;
  return day.slice(0, 4) === today.slice(0, 4) ? monthDay : `${monthDay}, ${y}`;
}

/**
 * The day something was done, as {@link formatRushDay} says it but for the
 * weekday, which leads the past week instead ("Monday"): the line it sits in
 * says it has happened ("Bid given Monday"), so it can't read like next week's.
 */
export function formatRushPastDay(day: string, today: string): string {
  const ago = rushDaysBetween(day, today);
  return ago > 1 && ago < 7
    ? WEEKDAYS[new Date(`${day}T00:00:00Z`).getUTCDay()]!
    : formatRushDay(day, today);
}

/**
 * The tier a prospect is invited under (#4068 decision 10): the one named
 * "New members", whatever its case or spacing. A chapter that renamed it away
 * has none, and its Recruitment settings ask it to pick a role instead
 * (`spec/behavior/ifc-recruitment.md` § Bids).
 */
export const RUSH_NEW_MEMBERS_TIER_NAME = "New members";

export function rushNewMembersTier<T extends { name: string }>(
  tiers: readonly T[],
): T | null {
  const key = RUSH_NEW_MEMBERS_TIER_NAME.toLowerCase();
  return (
    tiers.find(
      (tier) => tier.name.trim().replace(/\s+/g, " ").toLowerCase() === key,
    ) ?? null
  );
}

// ── Bids ────────────────────────────────────────────────────────────────────

/**
 * Where a prospect stands with the chapter's bid. The chapter gives a bid and
 * hears the answer outside Frapp, and a member marks it here: `extended` is
 * Bid given, `accepted` is Joined, `declined` is Said no.
 */
export const RUSH_BID_STATES = [
  "none",
  "extended",
  "accepted",
  "declined",
] as const;
export type RushBidState = (typeof RUSH_BID_STATES)[number];

/**
 * The two values shipped clients read in `bid_status`: someone who joined
 * still reads as a bid out, and every other state as none.
 */
export function rushLegacyBidStatus(state: RushBidState): "none" | "extended" {
  return state === "extended" || state === "accepted" ? "extended" : "none";
}
