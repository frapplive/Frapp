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
  EVENT_ALL_DAY_LABEL,
  EVENT_TENTATIVE_LABEL,
  EVENT_TIME_TBD_LABEL,
  eventDayNumber,
  type EventTiming,
} from "./event-timing";
import {
  DEFAULT_POINT_WORDS,
  pointWord,
  raised,
  type PointWords,
} from "./point-words";
import { proposedTaskRepeatLine } from "./repeat-draft";
import { peopleCountLabel } from "./role-summary";
import { TASK_NO_DUE_DATE_LABEL } from "./task-due";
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

/**
 * How a request ended.
 *
 * - `proposed`: a card is waiting; `suggestion` is it.
 * - `needs_event`: the points are for everyone who came to an event, and
 *   which event is not clear. `event_choice` lists the ones to pick from.
 * - `unclear`: an action fits, and something it needs was not said.
 * - `no_action`: nothing this member can do here fits the request.
 * - `refused`: the model provider declined the request.
 * - `unavailable`: nothing was attempted; `reason` says why.
 */
export const ACT_STATUSES = [
  "proposed",
  "needs_event",
  "unclear",
  "no_action",
  "refused",
  "unavailable",
] as const;
export type ActStatus = (typeof ACT_STATUSES)[number];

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
    lines.push({ kind: "proof", text: "Needs a photo to mark done" });
  } else if (task.proof_kind === "link") {
    lines.push({ kind: "proof", text: "Needs a link to mark done" });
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
    field_task_points: title,
    card_points_title_give: `Give ${words.points}`,
    card_points_title_take: `Take away ${words.points}`,
    points_label: `${title} for coming`,
    bad_event_points: `Enter a whole number of ${words.points} from 0 to ${POINTS_ADJUSTMENT_MAX.toLocaleString("en-US")}.`,
    self_left_out: `You can't change your own ${words.points}, so you are left out.`,
    give_points: `Give or take away ${words.points}`,
    missing_amount: `Say how many ${words.points}.`,
    too_many_members: `That is more members than one ${words.points} change can hold. Split it up.`,
    over_limit: `That is more ${words.point} changes than your chapter allows in an hour. Take some members off, or raise the limit in Points settings.`,
    partial: `Some members got their ${words.points} and the rest did not go through. Confirm again to finish. Nobody is changed twice.`,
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
   * Turns the card into its fields, filled in from the card, for everything
   * the card does not show (#5117); an event's card grows into the ordinary
   * event form in place on web (2026-11-22).
   */
  edit: "Edit",
  /** Over an event card's form while it is grown in the card (R15Ask). */
  editing: "Editing",
  /**
   * An event card's rows in the new app (R11Card): what each detail is, and
   * what is missing as an Add in the row (R15Ask, "a card with something
   * missing"). Create event waits, greyed, until a time is set.
   */
  field_where: "Where",
  field_invited: "Invited",
  add_time: "Add a time",
  add_place: "Add a place",
  time_first: "Time needed",
  /** The X that folds an event card's form back into the card (web). */
  close_event_form: "Close the form",
  mine_only: "Only you see this.",
  no_members: "Add at least one member to confirm.",
  /** The points field under a points card's Edit (#5117). */
  field_amount: ACT_DEFAULT_POINTS.field_amount,
  amount_hint: ACT_DEFAULT_POINTS.amount_hint,
  bad_amount: ACT_DEFAULT_POINTS.bad_amount,
  no_reason: ACT_DEFAULT_POINTS.no_reason,
  /** A task card's fields under its Edit on web (#5117). */
  field_task_name: "Task",
  field_details: "Details",
  /** A task card's points and proof fields under Edit (2026-11-22). */
  field_task_points: ACT_DEFAULT_POINTS.field_task_points,
  field_task_proof: "Proof to mark it done",
  /** A repeating task card's Edit (#6666): how it repeats, or not. */
  field_task_repeat: "Repeat",
  no_task_name: "Give the task a name.",
  need_assignee: "Pick who this is for.",
  /** Not held for the member any more: it says so, and no more (#7740). */
  gone: "No longer waiting. Ask again to redo it.",
  /** A card decided or run out before this screen saw it (#7740). */
  gone_accepted: "Already confirmed.",
  gone_dismissed: "Already dismissed.",
  gone_expired: "Expired after a day. Ask again to redo it.",
  gone_unavailable: "You can't confirm this any more. Nothing was changed.",
  cancelled: "Dismissed. Nothing was changed.",
  failed: "That didn't go through. Try again.",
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
  /** The card's top line, beside its kind's icon. */
  card_points_title_give: ACT_DEFAULT_POINTS.card_points_title_give,
  card_points_title_take: ACT_DEFAULT_POINTS.card_points_title_take,
  card_task_title: "New task",
  card_event_title: "New event",
  /** Ask's edits to an event on the calendar (#7997). */
  card_agenda_title: "Agenda",
  card_event_change_title: "Event change",
  field_item: "Item",
  field_items: "Items",
  field_event: "Event",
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
  field_for: "For",
  field_due: "Due",
  show_members: "Show members",
  hide_members: "Hide members",
  remove_member: "Remove",
  add_member: "Add a member",
  pick_member: "Pick who",
  /** A task card with no due date (#5761): it may be confirmed as it is. */
  pick_due: TASK_NO_DUE_DATE_LABEL,
  pick_event: "Which event?",
  no_recent_events: "There are no recent events to pick from.",
  former_member: "A former member",
  /**
   * Who an event proposed on the card is for, when the card carries no
   * invite list of its own (one saved before #5853).
   */
  everyone_required: "Required for everyone",
  everyone_optional: "Optional, everyone invited",
  /**
   * Points nobody said and nothing could be copied from (Paul, 2026-11-16,
   * #5148): the field is left empty and marked, and the card waits for it.
   */
  points_label: ACT_DEFAULT_POINTS.points_label,
  points_missing: "You didn't say, and nothing matches. Enter 0 for none.",
  bad_event_points: ACT_DEFAULT_POINTS.bad_event_points,
  event_push: "Everyone invited is notified once it's created.",
  points_push: "Each member is notified.",
  task_push: "They are notified once it's created.",
  self_left_out: ACT_DEFAULT_POINTS.self_left_out,
  done_task: "Task created.",
  done_event: "Event created.",
  done_agenda: "Added to",
  done_event_change: "Changed",
  /** A created task's link: Activity, where tasks live since #5948. */
  open_activity: "Open Activity",
  open_events: "Open Calendar",
  /**
   * After points are given: the chapter ledger for a role that reads it,
   * else Directory's standings (Points has no page of its own since #5950).
   */
  open_ledger: "Open the ledger",
  open_standings: "See standings",
  /** A created event's link goes to the event itself. */
  open_event: "Open event",
  waiting: "Waiting for you",
} as const;

function members(count: number): string {
  return count === 1 ? "1 member" : `${count} members`;
}

/** "5 points", "1 merit": an amount's size, in the chapter's word. */
function pointsOf(amount: number, words: PointWords): string {
  const size = Math.abs(amount);
  return `${size} ${pointWord(size, words)}`;
}

/**
 * The count beside an event card's Invited faces (R11Card): "6 people, all
 * required", or "6 people" when some may skip it.
 */
export function actInvitedCountLine(
  count: number,
  allRequired: boolean,
): string {
  const people = peopleCountLabel(count);
  return allRequired ? `${people}, all required` : people;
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

/**
 * The shape of a proposed event beyond its instants (#6099): all day or
 * time TBD on its days, tentative, or a timed one whose end nobody gave.
 * Every field is optional, so a card made before them reads as timed.
 */
export interface ActEventShape {
  timing?: EventTiming | null;
  /** A dated event's first day, `YYYY-MM-DD`. */
  start_date?: string | null;
  /** An all-day event's last day, `YYYY-MM-DD`; its first for one day. */
  end_date?: string | null;
  is_tentative?: boolean | null;
  /**
   * A timed event the source gave no end for: the card shows the hour after
   * the start as Frapp's guess, labelled, never as if it had been said.
   */
  end_guessed?: boolean | null;
}

/** Said after a guessed end, so it never reads as one the source gave. */
export const ACT_END_GUESSED_LABEL = "end not given, an hour shown";

/** A day as a calendar day, whatever the reader's zone: noon UTC. */
function calendarDay(day: string | null | undefined): Date | null {
  if (eventDayNumber(day) === null) return null;
  const at = new Date(`${day}T12:00:00.000Z`);
  return Number.isNaN(at.getTime()) ? null : at;
}

/**
 * A dated proposal's days and words, or null for a timed one: "Monday,
 * December 1" or "Monday, December 1 to Wednesday, December 3", over "All
 * day" or "Time TBD".
 */
function datedWhen(shape: ActEventShape | undefined): {
  first: Date;
  date: string;
  times: string;
} | null {
  if (!shape?.timing || shape.timing === "timed") return null;
  const first = calendarDay(shape.start_date);
  if (!first) return null;
  const format = (at: Date) =>
    new Intl.DateTimeFormat("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(at);
  const last =
    shape.timing === "all_day" && shape.end_date !== shape.start_date
      ? calendarDay(shape.end_date)
      : null;
  return {
    first,
    date: last ? `${format(first)} to ${format(last)}` : format(first),
    times:
      shape.timing === "all_day" ? EVENT_ALL_DAY_LABEL : EVENT_TIME_TBD_LABEL,
  };
}

/** "9 to 10 PM" with what the card must also say after it. */
function withShape(times: string, shape: ActEventShape | undefined): string {
  const after = [
    shape?.end_guessed && (!shape.timing || shape.timing === "timed")
      ? ACT_END_GUESSED_LABEL
      : null,
    shape?.is_tentative ? EVENT_TENTATIVE_LABEL : null,
  ].filter(Boolean);
  return after.length === 0 ? times : `${times} · ${after.join(" · ")}`;
}

/**
 * When a proposed event is, written out in full ("Tuesday, November 17,
 * 7:00 PM to 8:00 PM"): the card is what the officer confirms, so nothing in
 * it is abbreviated. An end on another day names that day too. Empty when
 * the start cannot be read. A dated one (#6099) reads its days ("Monday,
 * December 1, All day"), and a tentative one or a guessed end says so.
 */
export function actWhenLine(
  start: string,
  end: string,
  timeZone?: string,
  shape?: ActEventShape,
): string {
  const dated = datedWhen(shape);
  if (dated) return withShape(`${dated.date}, ${dated.times}`, shape);
  const from = new Date(start);
  const to = new Date(end);
  if (Number.isNaN(from.getTime())) return "";
  const zone = timeZone ? { timeZone } : {};
  const day = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    ...zone,
  });
  const time = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    ...zone,
  });
  const opens = `${day.format(from)}, ${time.format(from)}`;
  if (Number.isNaN(to.getTime())) return withShape(opens, shape);
  return withShape(
    day.format(from) === day.format(to)
      ? `${opens} to ${time.format(to)}`
      : `${opens} to ${day.format(to)}, ${time.format(to)}`,
    shape,
  );
}

/**
 * A proposed event's date as the card draws it (#5148): a small tile with
 * the weekday and the day of the month, then the whole date, then the
 * times. An end on another day names that day ("9:00 PM to 1:00 AM
 * Saturday"). Null when the start cannot be read. A dated one (#6099)
 * shows its days and "All day" or "Time TBD" in place of times, and a
 * tentative one or a guessed end says so after them.
 */
export function actWhenParts(
  start: string,
  end: string,
  timeZone?: string,
  shape?: ActEventShape,
): { weekday: string; day: string; date: string; times: string } | null {
  const dated = datedWhen(shape);
  if (dated) {
    const utc = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
        dated.first,
      );
    return {
      weekday: utc({ weekday: "short" }).toUpperCase(),
      day: utc({ day: "numeric" }),
      date: dated.date,
      times: withShape(dated.times, shape),
    };
  }
  const from = new Date(start);
  if (Number.isNaN(from.getTime())) return null;
  const to = new Date(end);
  const zone = timeZone ? { timeZone } : {};
  const format = (options: Intl.DateTimeFormatOptions, at: Date) =>
    new Intl.DateTimeFormat("en-US", { ...options, ...zone }).format(at);
  const date = format({ weekday: "long", month: "long", day: "numeric" }, from);
  const time = (at: Date) => format({ hour: "numeric", minute: "2-digit" }, at);
  let times = time(from);
  if (!Number.isNaN(to.getTime())) {
    const sameDay =
      format({ year: "numeric", month: "numeric", day: "numeric" }, from) ===
      format({ year: "numeric", month: "numeric", day: "numeric" }, to);
    // "6:48 to 7:48 PM" when both are in the same half of the day.
    const opens = time(from);
    const closes = time(to);
    const half = (text: string) => text.slice(-2);
    const opensShort =
      sameDay && half(opens) === half(closes) ? opens.slice(0, -3) : opens;
    times = sameDay
      ? `${opensShort} to ${closes}`
      : `${opens} to ${closes} ${format({ weekday: "long" }, to)}`;
  }
  return {
    weekday: format({ weekday: "short" }, from).toUpperCase(),
    day: format({ day: "numeric" }, from),
    date,
    times: withShape(times, shape),
  };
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
