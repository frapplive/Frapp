import {
  describeRepeatPattern,
  parseRepeatRule,
  seriesExtent,
} from "./recurrence";
import {
  POINTS_ADJUSTMENT_MAX,
  POINTS_REASON_MAX_LENGTH,
} from "./field-limits";
import {
  DEFAULT_POINT_WORDS,
  pointWord,
  raised,
  type PointWords,
} from "./point-words";
import { proposedTaskRepeatLine } from "./repeat-draft";
import { TASK_FOLLOWER_COPY } from "./task-follower";

/**
 * Asking Frapp to do something (#718, `spec/behavior/ai.md` § Asking Frapp to
 * do something): what the API answers and the words both clients show.
 *
 * An officer types a request ("give 5 points to everyone who came tonight").
 * Nothing is done by asking: the answer is a card that says exactly what
 * would happen, and only the officer's Confirm does it.
 *
 * A reader ignores a `status`, an `action`, a note `type` or a `missing`
 * value it does not know (it shows the generic line), so an installed mobile
 * build keeps working when the list grows.
 */

export const ACT_REQUEST_MAX_LENGTH = 1000;

/** The actions the agent can propose. Open on the wire. */
export const ACT_ACTIONS = [
  "give_points",
  "create_task",
  "create_event",
  "add_agenda_items",
  "edit_event",
] as const;
export type ActAction = (typeof ACT_ACTIONS)[number];

/** What an `unclear` request left out. */
export const ACT_MISSING = [
  "amount",
  "reason",
  "people",
  "title",
  "date",
  "time",
  "attendance_access",
  "nobody_attended",
  "too_many_members",
  "invitees",
  "event_type",
  "audience",
  "event",
  "which_event",
  "no_time",
  "changes",
  "request",
] as const;
export type ActMissing = (typeof ACT_MISSING)[number];

/** Things the card says beside the proposal. */
export const ACT_NOTE_TYPES = [
  "matched_name",
  "unmatched_name",
  "ambiguous_name",
  "role_members",
  "self_left_out",
] as const;
export type ActNoteType = (typeof ACT_NOTE_TYPES)[number];

/** A proposal the member asked for waits this long, then is gone. */
export const ACT_PROPOSAL_EXPIRY_DAYS = 1;

/** The facts a proposed task's card lists beside its title and due. */
export type ActTaskFactKind = "repeat" | "points" | "proof" | "steps" | "from";

/**
 * The rest of a proposed task (2026-11-22): how it repeats (#6666), then in
 * the order the New task form asks for them its points, what Mark done
 * needs, its steps and the group it is from. One fact each, only what was
 * set, so a card for a plain task reads as it did. Web and the phone show
 * these same words in this order.
 */
export function actTaskFactLines(
  task: {
    point_reward?: number | null;
    proof_kind?: string | null;
    subtasks?: readonly string[] | null;
    due_date?: string | null;
    recurrence_rule?: string | null;
  },
  fromName: string | null,
  words: PointWords = DEFAULT_POINT_WORDS,
): { kind: ActTaskFactKind; text: string }[] {
  const lines: { kind: ActTaskFactKind; text: string }[] = [];
  // How it repeats (#6666), first: it says when the task comes back.
  const repeat = proposedTaskRepeatLine(task.recurrence_rule, task.due_date);
  if (repeat) lines.push({ kind: "repeat", text: repeat });
  const points = task.point_reward ?? 0;
  if (points > 0) {
    lines.push({
      kind: "points",
      // The same words a made task's points read in (`formatPoints`).
      text: pointsOf(points, words),
    });
  }
  if (task.proof_kind === "photo") {
    lines.push({ kind: "proof", text: "Needs a photo" });
  } else if (task.proof_kind === "link") {
    lines.push({ kind: "proof", text: "Needs a link" });
  }
  const steps = task.subtasks?.length ?? 0;
  if (steps > 0) {
    lines.push({
      kind: "steps",
      text: steps === 1 ? "1 step" : `${steps} steps`,
    });
  }
  if (fromName) {
    lines.push({ kind: "from", text: TASK_FOLLOWER_COPY.chip(fromName) });
  }
  return lines;
}

/**
 * The words of a proposal that name points, in the chapter's own word
 * (#7551): "Give merits", "Merits for coming". `ACT_COPY` keeps the default
 * words under the same keys for the legacy screens.
 */
export function actPointsCopy(words: PointWords) {
  const title = raised(words.points);
  return {
    field_amount: `${title} each`,
    amount_hint: `A minus sign takes ${words.points} away.`,
    bad_amount: `Enter a whole number of ${words.points} other than 0, up to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}.`,
    no_reason: `Say what the ${words.points} are for.`,
    points_label: `${title} for coming`,
    ask_points: `How many ${words.points} is coming worth?`,
    points_first: `${title} needed`,
    bad_event_points: `Enter a whole number of ${words.points} from 0 to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}.`,
    self_left_out: `You can't change your own ${words.points}, so you are left out.`,
    give_points: `Give or take away ${words.points}`,
    missing_amount: `Say how many ${words.points}.`,
    too_many_members: `That is more members than one ${words.points} change can hold. Split it up.`,
    over_limit: `That is more ${words.point} changes than your chapter allows in an hour. Take some members off, or raise the limit in Points settings.`,
    partial: "Some didn't go through. Confirm again to finish.",
  } as const;
}

const ACT_DEFAULT_POINTS = actPointsCopy(DEFAULT_POINT_WORDS);

/**
 * The words a proposal in the Ask conversation shows, shared so web and
 * mobile cannot drift. What surrounds the card (the field, the empty state)
 * is `ASK_COPY`'s.
 */
export const ACT_COPY = {
  cancel: "Cancel",
  /**
   * The card's named action (Paul, 2026-11-16, #5148): one button that says
   * what it does, beside Edit. A points card's is `actPointsAction`.
   */
  create_event: "Create event",
  create_task: "Create task",
  add_to_agenda: "Add to agenda",
  save_change: "Save change",
  /** The ··· menu in a card's corner: Dismiss and Report this (#5148). */
  more: "More",
  dismiss: "Dismiss",
  /**
   * Opens New event's or New task's own form, filled in from the card
   * (2026-11-22); a points card's two fields open on it (#5117).
   */
  edit: "Edit",
  /** Over New event's form while it stands for a card. */
  editing: "Editing",
  /**
   * What a card still needs, asked over it, with the answer to press beside
   * it: the action waits, greyed, until a time and points are given.
   */
  ask_time: "What time does it start?",
  add_time: "Add a time",
  time_first: "Time needed",
  ask_points: ACT_DEFAULT_POINTS.ask_points,
  points_first: ACT_DEFAULT_POINTS.points_first,
  no_points: "None",
  other_points: "Other",
  /** How long an event goes on whose end nobody gave: its card guesses. */
  about_an_hour: "About an hour",
  ask_who: "Who is it for?",
  pick_someone: "Pick someone",
  who_first: "Name needed",
  no_members: "Add at least one member to confirm.",
  /** The points field under a points card's Edit (#5117). */
  field_amount: ACT_DEFAULT_POINTS.field_amount,
  amount_hint: ACT_DEFAULT_POINTS.amount_hint,
  bad_amount: ACT_DEFAULT_POINTS.bad_amount,
  no_reason: ACT_DEFAULT_POINTS.no_reason,
  /** Not held for the member any more: it says so, and no more (#7740). */
  gone: "No longer waiting. Ask again to redo it.",
  /** A card decided or run out before this screen saw it (#7740). */
  gone_accepted: "Already confirmed.",
  gone_dismissed: "Already dismissed.",
  gone_expired: "Expired after a day. Ask again to redo it.",
  gone_unavailable: "You can't confirm this any more. Nothing was changed.",
  cancelled: "Dismissed. Nothing was changed.",
  failed: "That didn't go through.",
  /** Why Confirm was refused, by the API's error code. */
  refused_confirm: {
    "ai.suggestion.points.over_limit": ACT_DEFAULT_POINTS.over_limit,
    "ai.suggestion.points.partial": ACT_DEFAULT_POINTS.partial,
    "ai.suggestion.points.no_members":
      "None of these members are in the chapter any more.",
    "ai.suggestion.incomplete":
      "Something on this card is missing. Fill it in, then confirm.",
    "ai.suggestion.stale":
      "This event changed after the card was made. Ask again to see it as it is now.",
  },
  no_action: "That isn't something Frapp Intelligence can do for you here.",
  no_action_can: "It can:",
  action_labels: {
    give_points: ACT_DEFAULT_POINTS.give_points,
    create_task: "Create a task",
    create_event: "Create an event",
    add_agenda_items: "Add to an agenda",
    edit_event: "Change an event",
  } satisfies Record<ActAction, string>,
  missing: {
    amount: ACT_DEFAULT_POINTS.missing_amount,
    reason: ACT_DEFAULT_POINTS.no_reason,
    people: "Say who it is for.",
    title: "Say what it is called.",
    date: "Say which day.",
    time: "Say what time it starts.",
    attendance_access:
      "You can't see attendance for events, so name the members instead.",
    nobody_attended: "Nobody is marked as having attended that event.",
    too_many_members: ACT_DEFAULT_POINTS.too_many_members,
    invitees: "Say which roles or tiers are invited.",
    event_type: "Say which event type it is.",
    audience: "Say which role, tier, class or major it is for.",
    event: "Say which event.",
    which_event: "Say which event.",
    no_time: "This event has no time to move. Change its day on the event.",
    changes: "Say what to change.",
    request:
      "I couldn't work out what to do from that. Try saying it another way.",
  } satisfies Record<ActMissing, string>,
  /** An agenda card whose event isn't picked yet (#7997). */
  card_agenda_title: "Agenda",
  /** What changes on an event, beside each old and new (#7997). */
  field_change: {
    name: "Name",
    description: "Details",
    location: "Place",
    notes: "Notes",
    start_time: "Starts",
    end_time: "Ends",
  },
  scope_this: "This event",
  scope_all: "All events",
  field_repeats: "Repeats",
  field_reason: "Reason",
  field_members: "Members",
  remove_member: "Remove",
  add_member: "Add a member",
  pick_event: "Which event?",
  no_recent_events: "There are no recent events to pick from.",
  former_member: "A former member",
  /**
   * Who an event proposed on the card is for, when the card carries no
   * invite list of its own (one saved before #5853).
   */
  everyone_required: "Required for everyone",
  everyone_optional: "Everyone is invited",
  points_label: ACT_DEFAULT_POINTS.points_label,
  bad_event_points: ACT_DEFAULT_POINTS.bad_event_points,
  self_left_out: ACT_DEFAULT_POINTS.self_left_out,
  /** Under a card once it is made, with who heard: "Created. Sam has been notified." */
  created: "Created.",
  told: (name: string) => `${name} has been notified.`,
  told_invited: "Everyone invited has been notified.",
  told_them: "They have been notified.",
  done_agenda: "Added to the agenda.",
  done_event_change: "Changed.",
  open_task: "Open task",
  open_events: "Open Calendar",
  /**
   * After points are given: the chapter ledger for a role that reads it,
   * else Directory's standings (Points has no page of its own since #5950).
   */
  open_ledger: "Open the ledger",
  open_standings: "See standings",
  /** A created event's link goes to the event itself. */
  open_event: "Open event",
} as const;

function members(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

/** "5 points", "1 merit": an amount's size, in the chapter's word. */
function pointsOf(amount: number, words: PointWords): string {
  const size = Math.abs(amount);
  return `${size} ${pointWord(size, words)}`;
}

/** "Give 5 points to 42 members" / "Take 10 points away from 1 member". */
export function actPointsHeadline(
  amount: number,
  count: number,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return amount < 0
    ? `Take ${pointsOf(amount, words)} away from ${members(count)}`
    : `Give ${pointsOf(amount, words)} to ${members(count)}`;
}

/** The size line of a points card: every bulk action says its size plainly. */
export function actPointsTotalLine(
  amount: number,
  count: number,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  if (count <= 1) return "";
  const total = Math.abs(amount) * count;
  return `${total.toLocaleString("en-US")} ${words.points} in all, in ${count} separate changes.`;
}

/** A points card's named action: "Give 5 points" / "Take away 10 points". */
export function actPointsAction(
  amount: number,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  return amount < 0
    ? `Take away ${pointsOf(amount, words)}`
    : `Give ${pointsOf(amount, words)}`;
}

/**
 * An event card's points line: "10 points", "10 points each time" for a
 * series, "No points" for 0.
 */
export function actEventPointsLine(
  value: number,
  repeats: boolean,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  if (value === 0) return `No ${words.points}`;
  const amount = pointsOf(value, words);
  return repeats ? `${amount} each time` : amount;
}

/**
 * Where points nobody said were copied from, under them: "From your Chapter
 * meeting event type", "Same as your last Study hours". Empty without one.
 */
export function actPointsFromLine(
  from: { kind: string; name: string } | null | undefined,
): string {
  if (!from?.name) return "";
  if (from.kind === "type") return `From your ${from.name} event type`;
  if (from.kind === "event") return `Same as your last ${from.name}`;
  return "";
}

/**
 * Points typed into an event card's empty field, or the line that stops
 * them: a whole number from 0 up.
 */
export function actEventPointsInput(
  input: string,
  words: PointWords = DEFAULT_POINT_WORDS,
): { ok: true; value: number } | { ok: false; error: string } {
  const typed = input.trim().replace(/[,\s]/g, "");
  const value = /^\d+$/.test(typed) ? Number(typed) : Number.NaN;
  return Number.isSafeInteger(value) && value <= POINTS_ADJUSTMENT_MAX
    ? { ok: true, value }
    : { ok: false, error: actPointsCopy(words).bad_event_points };
}

/** What the card says once a points proposal was carried out. */
export function actPointsDoneLine(
  amount: number,
  adjusted: number,
  skipped: number,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  const done =
    amount < 0
      ? `Took ${pointsOf(amount, words)} away from ${members(adjusted)}.`
      : `Gave ${pointsOf(amount, words)} to ${members(adjusted)}.`;
  return skipped > 0
    ? `${done} ${members(skipped)} ${skipped === 1 ? "was" : "were"} left out because they are no longer in the chapter.`
    : done;
}

/** When a proposed event starts: "Tuesday, November 17, 7:00 PM". */
export function actWhenLine(start: string, timeZone?: string): string {
  const at = new Date(start);
  if (Number.isNaN(at.getTime())) return "";
  const words = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-US", {
      ...options,
      ...(timeZone ? { timeZone } : {}),
    }).format(at);
  const day = words({ weekday: "long", month: "long", day: "numeric" });
  return `${day}, ${words({ hour: "numeric", minute: "2-digit" })}`;
}

/**
 * How a proposed series repeats, as the card draws it (#5148): "Every
 * Sunday until February 14, 2027" over "13 times". Null for one event or a
 * rule that cannot be read.
 */
export function actRepeatParts(
  rule: string | null | undefined,
  start: string,
): { line: string; count: string } | null {
  if (!rule) return null;
  const parsed = parseRepeatRule(rule);
  const first = new Date(start);
  if (!parsed || parsed.legacy || Number.isNaN(first.getTime())) return null;
  const pattern = describeRepeatPattern(rule, first);
  if (!pattern) return null;
  const extent = seriesExtent(first, rule);
  if (!extent) return { line: pattern, count: "" };
  const zone = parsed.timeZone;
  const year = (at: Date) =>
    new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      timeZone: zone,
    }).format(at);
  const last = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone: zone,
    ...(year(extent.last) !== year(first) ? { year: "numeric" as const } : {}),
  }).format(extent.last);
  return { line: `${pattern} until ${last}`, count: `${extent.count} times` };
}

/**
 * Whose attendance a points card was read from ("Everyone marked present or
 * late at Chapter Meeting, Thursday, November 12"), so a card never lists
 * members without saying where they came from. Empty without an event.
 */
export function actAttendanceLine(
  eventName: string | null | undefined,
  start: string | null | undefined,
  timeZone?: string,
): string {
  if (!eventName) return "";
  const at = start ? new Date(start) : null;
  const day =
    at && !Number.isNaN(at.getTime())
      ? new Intl.DateTimeFormat("en-US", {
          weekday: "long",
          month: "long",
          day: "numeric",
          ...(timeZone ? { timeZone } : {}),
        }).format(at)
      : "";
  return `Everyone marked present or late at ${eventName}${day ? `, ${day}` : ""}`;
}

/** One note beside a proposal, in words. Null for a note this build does not know. */
export function actNoteLine(
  note: {
    type: string;
    name?: string | null;
    matched?: string | null;
    count?: number | null;
  },
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  const name = note.name ?? "";
  switch (note.type) {
    case "matched_name":
      return `"${name}" was read as ${note.matched ?? "a member"}. Check that is who you meant.`;
    case "unmatched_name":
      return `Nobody in the chapter matched "${name}". Add them below if they should be included.`;
    case "ambiguous_name":
      return `More than one member matched "${name}". Add the one you meant below.`;
    case "role_members":
      return `"${name}" was read as the role, which ${members(note.count ?? 0)} ${note.count === 1 ? "holds" : "hold"}.`;
    case "self_left_out":
      return actPointsCopy(words).self_left_out;
    default:
      return null;
  }
}

/** What an unclear request says, with a fallback for a value this build does not know. */
export function actMissingLine(
  missing: string | null,
  words: PointWords = DEFAULT_POINT_WORDS,
): string {
  const copy = actPointsCopy(words);
  const lines: Record<string, string> = {
    ...ACT_COPY.missing,
    amount: copy.missing_amount,
    reason: copy.no_reason,
    too_many_members: copy.too_many_members,
  };
  return lines[missing ?? ""] ?? ACT_COPY.missing.request;
}

/** An action's label, or null for an action this build does not know. */
export function actActionLabel(
  action: string,
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  const labels: Record<string, string> = {
    ...ACT_COPY.action_labels,
    give_points: actPointsCopy(words).give_points,
  };
  return labels[action] ?? null;
}

/** Why a Confirm was refused, or null for a code this build has no words for. */
export function actConfirmRefusalLine(
  code: string | null,
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  const copy = actPointsCopy(words);
  const lines: Record<string, string> = {
    ...ACT_COPY.refused_confirm,
    "ai.suggestion.points.over_limit": copy.over_limit,
    "ai.suggestion.points.partial": copy.partial,
  };
  return lines[code ?? ""] ?? null;
}

/**
 * A points card's amount and reason as edited under its Edit (#5117), as the
 * changes Confirm sends: only what differs from the proposal, or the line to
 * show under the field that stops it.
 */
export function actPointsEdits(
  proposed: { amount: number; reason: string },
  amountInput: string,
  reasonInput: string,
  words: PointWords = DEFAULT_POINT_WORDS,
):
  | { ok: true; edits: { amount?: number; reason?: string } }
  | { ok: false; field: "amount" | "reason"; error: string } {
  const typed = amountInput.trim().replace(/[,\s]/g, "");
  const amount = /^[-+]?\d+$/.test(typed) ? Number(typed) : Number.NaN;
  if (
    !Number.isSafeInteger(amount) ||
    amount === 0 ||
    Math.abs(amount) > POINTS_ADJUSTMENT_MAX
  ) {
    return {
      ok: false,
      field: "amount",
      error: actPointsCopy(words).bad_amount,
    };
  }
  const reason = reasonInput.trim().slice(0, POINTS_REASON_MAX_LENGTH);
  if (!reason) {
    return {
      ok: false,
      field: "reason",
      error: actPointsCopy(words).no_reason,
    };
  }
  return {
    ok: true,
    edits: {
      ...(amount === proposed.amount ? {} : { amount }),
      ...(reason === proposed.reason ? {} : { reason }),
    },
  };
}
