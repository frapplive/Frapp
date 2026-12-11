import { FRAPP_LINK_KINDS, type FrappLink } from "./frapp-link";

/**
 * An event's agenda and attachments (#4934, `spec/behavior/events.md`
 * § Agenda and attachments). Both belong to one meeting, never to a series,
 * and are written whole by whoever can edit the event. The API's DTOs and
 * `normalizeAgenda` / `normalizeFrappLinks` enforce every limit here; the
 * `events` table checks only that each column is a list within its count
 * (`EVENT_AGENDA_MAX`, `FRAPP_LINKS_MAX`), so a writer that skips the
 * API gets no length check. The forms read them so a member never types past
 * one.
 */

/** Items on one meeting's agenda (the table's check holds the same number). */
export const EVENT_AGENDA_MAX = 30;
/** One agenda item: a short line, not a paragraph. */
export const EVENT_AGENDA_ITEM_MAX = 200;

/**
 * Where an agenda item tabled at an earlier meeting came from (#5534): the
 * minutes that first tabled it, that meeting's start, and how many meetings
 * have tabled it so far. Only the API sets it, when an officer adds a
 * suggested tabled item; a save keeps it by the item's `id` and never takes
 * it from the client, so it always names this chapter's minutes.
 */
export interface EventAgendaTabledFrom {
  meeting_id: string;
  start_time: string;
  times: number;
}

/** The chat message an agenda item was added from (#7689). */
export interface EventAgendaFromMessage {
  channel_id: string;
  message_id: string;
}

/** A stored `from_message`, or `null` when it isn't one. */
export function readAgendaFromMessage(
  value: unknown,
): EventAgendaFromMessage | null {
  if (!isRecord(value)) return null;
  const { channel_id, message_id } = value;
  return typeof channel_id === "string" &&
    channel_id &&
    typeof message_id === "string" &&
    message_id
    ? { channel_id, message_id }
    : null;
}

/**
 * The two parts of a meeting's agenda (#6478): its own items, then **New
 * business**, the items raised at the meeting, which stays open once the
 * rest locks. An item with no `section` is on the agenda itself.
 */
export type EventAgendaSection = "agenda" | "new_business";

/**
 * One agenda item. `id` is the client's, so a row keeps its place while the
 * list is reordered or checked off; `done` is checked off during the meeting
 * by whoever can edit the event. `tabled_from` is set on an item added from
 * an earlier meeting's Tabled list; absent or null otherwise.
 *
 * The outline (#6478) is three more fields, each left out at its default so
 * the stored list still reads as lines: `indented` makes the item a sub-item
 * of the top-level item above it (one level deep); `tabled` marks it tabled
 * during the meeting, in place of checking it off; `section` puts it under
 * New business. A save sent without `agenda_outline: true` (a phone build
 * from before the outline) keeps all three by the item's id, as `tabled_from`
 * is kept.
 */
export interface EventAgendaItem {
  id: string;
  text: string;
  done: boolean;
  tabled_from?: EventAgendaTabledFrom | null;
  /**
   * Who put the item on the agenda (#7283), a user id: the agenda's "Added
   * by Tess Vaughn" line (R15Meetings). Only the API sets it, on an item id
   * it hasn't stored before, and a save keeps it by the item's id, as
   * `tabled_from` is kept. Absent on items from before it, which then show
   * no line.
   */
  added_by?: string | null;
  /**
   * The chat message the item was added from (#7689): the agenda's link
   * back to it. Only the API sets it, on an item added with
   * `POST /v1/events/:id/agenda-items`, after checking the member adding it
   * can read that message; a save keeps it by the item's id, as `added_by`
   * is kept.
   */
  from_message?: EventAgendaFromMessage | null;
  indented?: boolean;
  tabled?: boolean;
  section?: EventAgendaSection;
}

/**
 * One of a meeting's attachments: a Frapp link (`frapp-link.ts`), the one
 * object tasks share. At most `FRAPP_LINKS_MAX`; read with `readFrappLinks`.
 */
export type EventAttachment = FrappLink;

/** An agenda item's text as stored: trimmed, inner whitespace collapsed. */
export function normalizeAgendaText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/**
 * The words an agenda item or a tabled matter is told apart by (#5534):
 * case, spacing and end punctuation don't make a different matter, so
 * "Formal budget." on the minutes is the agenda's "Formal budget". The one
 * rule the API's suggestions, the minutes draft, a minutes save and both
 * apps compare with.
 */
export function agendaMatterKey(text: string): string {
  return normalizeAgendaText(text)
    .toLowerCase()
    .replace(/[.!?;:,\s]+$/, "");
}

/**
 * Why an agenda can't be saved, or `null` when it can. The same rule the API
 * applies, so a form can say it before the request.
 */
export function agendaProblem(
  items: readonly Pick<EventAgendaItem, "text">[],
): string | null {
  if (items.length > EVENT_AGENDA_MAX) {
    return `An agenda holds at most ${EVENT_AGENDA_MAX} items.`;
  }
  for (const item of items) {
    const text = normalizeAgendaText(item.text);
    if (!text) return "An agenda item needs some text.";
    if (text.length > EVENT_AGENDA_ITEM_MAX) {
      return `Keep each agenda item under ${EVENT_AGENDA_ITEM_MAX} characters.`;
    }
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * An event read's `agenda_revision` (#6483), which an agenda save sends back
 * so one made from a stale copy is refused; `undefined` when the read has
 * none (an API from before it), and the save then goes without it.
 */
export function readAgendaRevision(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0
    ? value
    : undefined;
}

/**
 * An event read's agenda, as both apps draw it: the read has no response
 * schema, so a missing or malformed list reads as empty, and an entry that
 * isn't an item is skipped rather than drawn broken.
 */
export function readEventAgenda(value: unknown): EventAgendaItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry): EventAgendaItem[] => {
    if (
      !isRecord(entry) ||
      typeof entry.id !== "string" ||
      typeof entry.text !== "string"
    ) {
      return [];
    }
    const item: EventAgendaItem = {
      id: entry.id,
      text: entry.text,
      done: entry.done === true,
    };
    const from = readAgendaTabledFrom(entry.tabled_from);
    if (from) item.tabled_from = from;
    if (typeof entry.added_by === "string" && entry.added_by) {
      item.added_by = entry.added_by;
    }
    const fromMessage = readAgendaFromMessage(entry.from_message);
    if (fromMessage) item.from_message = fromMessage;
    return [
      withAgendaOutline(item, {
        indented: entry.indented === true,
        tabled: entry.tabled === true,
        section: entry.section === "new_business" ? "new_business" : "agenda",
      }),
    ];
  });
}

/** An item's outline fields, each read at its default when absent. */
export interface AgendaOutlineFields {
  indented: boolean;
  tabled: boolean;
  section: EventAgendaSection;
}

/** The section an item is in: New business, or the agenda itself. */
export function agendaSectionOf(
  item: Pick<EventAgendaItem, "section">,
): EventAgendaSection {
  return item.section === "new_business" ? "new_business" : "agenda";
}

/** An item's outline fields, read at their defaults. */
export function agendaOutlineOf(item: EventAgendaItem): AgendaOutlineFields {
  return {
    indented: item.indented === true,
    tabled: item.tabled === true,
    section: agendaSectionOf(item),
  };
}

/**
 * `item` with its outline set, each field left out at its default, so an
 * agenda with no outline is stored and compared exactly as before #6478.
 */
export function withAgendaOutline(
  item: EventAgendaItem,
  outline: AgendaOutlineFields,
): EventAgendaItem {
  const rest: EventAgendaItem = { ...item };
  delete rest.indented;
  delete rest.tabled;
  delete rest.section;
  return {
    ...rest,
    ...(outline.indented ? { indented: true } : {}),
    ...(outline.tabled ? { tabled: true } : {}),
    ...(outline.section === "new_business"
      ? { section: "new_business" as const }
      : {}),
  };
}

/**
 * The agenda in the shape it is stored and drawn (#6478): the agenda's own
 * items first and New business after, each in the order it was in; the
 * first item of either part never indented (a sub-item needs an item above
 * it in its part); and a tabled item never also checked off. Every save
 * and every change both apps make goes through it.
 */
export function normalizeAgendaOutline(
  items: readonly EventAgendaItem[],
): EventAgendaItem[] {
  const ordered = [
    ...items.filter((item) => agendaSectionOf(item) === "agenda"),
    ...items.filter((item) => agendaSectionOf(item) === "new_business"),
  ];
  return ordered.map((item, index) => {
    const outline = agendaOutlineOf(item);
    const above = ordered[index - 1];
    const indented =
      outline.indented &&
      above !== undefined &&
      agendaSectionOf(above) === outline.section;
    const next = withAgendaOutline(item, { ...outline, indented });
    return outline.tabled && next.done ? { ...next, done: false } : next;
  });
}

/** One row of the agenda as drawn: the item, and its place in the outline. */
export interface AgendaOutlineRow {
  item: EventAgendaItem;
  /** 0 for a top-level item, 1 for a sub-item. */
  depth: 0 | 1;
  /** "1", "2" for top-level items, "a", "b" for a parent's sub-items. */
  marker: string;
}

/**
 * The rows of one part of the agenda, as both apps draw them, numbered as
 * an outline is ("1.", then "a." under it). New business numbers on from
 * the agenda's own items, as a printed order of business does.
 */
export function agendaOutlineRows(
  items: readonly EventAgendaItem[],
  section: EventAgendaSection,
): AgendaOutlineRow[] {
  const ordered = normalizeAgendaOutline(items);
  let top = ordered.filter(
    (item) => agendaSectionOf(item) === "agenda" && item.indented !== true,
  ).length;
  if (section === "agenda") top = 0;
  let sub = 0;
  const rows: AgendaOutlineRow[] = [];
  for (const item of ordered) {
    if (agendaSectionOf(item) !== section) continue;
    if (item.indented) {
      rows.push({ item, depth: 1, marker: subItemMarker(sub) });
      sub += 1;
    } else {
      top += 1;
      sub = 0;
      rows.push({ item, depth: 0, marker: String(top) });
    }
  }
  return rows;
}

function subItemMarker(index: number): string {
  // a … z, then aa, ab …: an agenda holds at most 30 items.
  const letters = "abcdefghijklmnopqrstuvwxyz";
  return index < letters.length
    ? letters[index]!
    : `${letters[Math.floor(index / letters.length) - 1]}${letters[index % letters.length]}`;
}

/**
 * Whether the item can be indented under the one above it (#6478): it is
 * top-level, and an item of its own part is above it. One with sub-items of
 * its own can't, since the outline is one level deep.
 */
export function canIndentAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
): boolean {
  const ordered = normalizeAgendaOutline(items);
  const index = ordered.findIndex((item) => item.id === id);
  const item = ordered[index];
  const above = ordered[index - 1];
  const below = ordered[index + 1];
  return (
    item !== undefined &&
    item.indented !== true &&
    above !== undefined &&
    agendaSectionOf(above) === agendaSectionOf(item) &&
    !(
      below?.indented === true &&
      agendaSectionOf(below) === agendaSectionOf(item)
    )
  );
}

/** Whether the item is a sub-item that can move back out a level. */
export function canOutdentAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
): boolean {
  return items.some((item) => item.id === id && item.indented === true);
}

/** The agenda with the item indented under the one above it, when it can be. */
export function indentAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
): EventAgendaItem[] {
  if (!canIndentAgendaItem(items, id)) return normalizeAgendaOutline(items);
  return normalizeAgendaOutline(
    items.map((item) =>
      item.id === id
        ? withAgendaOutline(item, { ...agendaOutlineOf(item), indented: true })
        : item,
    ),
  );
}

/** The agenda with the sub-item moved back out to the top level. */
export function outdentAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
): EventAgendaItem[] {
  return normalizeAgendaOutline(
    items.map((item) =>
      item.id === id
        ? withAgendaOutline(item, { ...agendaOutlineOf(item), indented: false })
        : item,
    ),
  );
}

/**
 * The agenda with the item marked tabled, or no longer tabled (#6478): a
 * tabled item is put off to a later meeting rather than checked off, so
 * marking it clears its check. `tabled` sets the mark to that value rather
 * than flipping it, as {@link toggleAgendaItem}'s `done` does (#6483).
 */
export function toggleAgendaTabled(
  items: readonly EventAgendaItem[],
  id: string,
  tabled?: boolean,
): EventAgendaItem[] {
  return normalizeAgendaOutline(
    items.map((item) => {
      if (item.id !== id) return item;
      const outline = agendaOutlineOf(item);
      const next = tabled ?? !outline.tabled;
      // Marking clears the check; taking the mark off leaves it, so a
      // replayed un-mark (#6483) keeps a check-off made since.
      return withAgendaOutline(
        { ...item, done: next ? false : item.done },
        { ...outline, tabled: next },
      );
    }),
  );
}

/**
 * The agenda with a new item on the end of one part: the agenda's own
 * items, or New business.
 */
export function addAgendaItem(
  items: readonly EventAgendaItem[],
  text: string,
  section: EventAgendaSection,
  id: string,
): EventAgendaItem[] {
  return normalizeAgendaOutline([
    ...items,
    withAgendaOutline(
      { id, text: normalizeAgendaText(text), done: false },
      { indented: false, tabled: false, section },
    ),
  ]);
}

/**
 * The agenda without the item. A top-level item's sub-items stay, under
 * the item above them, or at the top level when there is none, as an
 * outline's do in Google Docs.
 */
export function removeAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
): EventAgendaItem[] {
  return normalizeAgendaOutline(items.filter((item) => item.id !== id));
}

/** The item and, for a top-level item, the sub-items under it. */
function agendaBlock(
  ordered: readonly EventAgendaItem[],
  index: number,
): number {
  const item = ordered[index];
  if (!item || item.indented) return 1;
  let end = index + 1;
  while (
    end < ordered.length &&
    ordered[end]!.indented === true &&
    agendaSectionOf(ordered[end]!) === agendaSectionOf(item)
  ) {
    end += 1;
  }
  return end - index;
}

function topLevelIndex(
  ordered: readonly EventAgendaItem[],
  index: number,
): number {
  let at = index;
  while (at > 0 && ordered[at]?.indented === true) at -= 1;
  return at;
}

/**
 * The agenda with the item dragged onto another's place in the same part,
 * as a drop leaves it (#6478). A top-level item moves with its sub-items,
 * and lands before or after the whole of the other item's group; a sub-item
 * moves on its own, and one dropped at the top of its part comes out to the
 * top level. Ids, not indexes, so a save that landed since the drag began
 * can't move the wrong item.
 */
export function moveAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
  ontoId: string,
): EventAgendaItem[] {
  const ordered = normalizeAgendaOutline(items);
  const from = ordered.findIndex((item) => item.id === id);
  let onto = ordered.findIndex((item) => item.id === ontoId);
  if (from < 0 || onto < 0 || from === onto) return ordered;
  const moving = ordered[from]!;
  if (agendaSectionOf(moving) !== agendaSectionOf(ordered[onto]!)) {
    return ordered;
  }
  const size = agendaBlock(ordered, from);
  if (onto > from && onto < from + size) return ordered;
  const down = onto > from;
  if (!moving.indented) onto = topLevelIndex(ordered, onto);
  const target = ordered[onto]!;
  const block = ordered.slice(from, from + size);
  const rest = [...ordered.slice(0, from), ...ordered.slice(from + size)];
  let at = rest.findIndex((item) => item.id === target.id);
  if (down) {
    at += moving.indented ? 1 : agendaBlock(rest, at);
  }
  rest.splice(at, 0, ...block);
  return normalizeAgendaOutline(rest);
}

/**
 * An agenda item's `tabled_from` as both apps and the API read it, or null
 * when it has none or it isn't one.
 */
export function readAgendaTabledFrom(
  value: unknown,
): EventAgendaTabledFrom | null {
  if (
    !isRecord(value) ||
    typeof value.meeting_id !== "string" ||
    typeof value.start_time !== "string" ||
    typeof value.times !== "number" ||
    !Number.isInteger(value.times) ||
    value.times < 1 ||
    Number.isNaN(Date.parse(value.start_time))
  ) {
    return null;
  }
  return {
    meeting_id: value.meeting_id,
    start_time: value.start_time,
    times: value.times,
  };
}

/**
 * The agenda with one item checked or unchecked. `done` sets it to that
 * value rather than flipping it, so an editor's change re-applied to an
 * agenda someone else saved meanwhile (#6483) doesn't undo the same
 * check-off made there too.
 */
export function toggleAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
  done?: boolean,
): EventAgendaItem[] {
  return items.map((item) =>
    item.id === id ? { ...item, done: done ?? !item.done } : item,
  );
}

/**
 * Whether an agenda can be checked off yet (Paul 2026-11-19: "shouldn't be
 * able to check off items unless the event has started?"): from the meeting's
 * start on, and after it ends too, so a secretary can catch up. A start that
 * can't be read doesn't hold the checkboxes. It is also when the agenda locks
 * to check-offs (Paul 2026-11-20, {@link agendaItemsChanged}): before it the
 * list is written, reordered and cut down; from it on, only checked off.
 * Both apps and the API read the start this one way.
 */
export function agendaCheckOffOpen(start: unknown, now: Date): boolean {
  const at = typeof start === "string" ? Date.parse(start) : Number.NaN;
  return Number.isNaN(at) || at <= now.getTime();
}

/**
 * The agenda with the item moved one step up or down its part, as the
 * keyboard's arrows and a screen reader's Move up and Move down do (#6478):
 * a top-level item, with its sub-items, past the whole of the item next to
 * it; a sub-item past the one row next to it, taking the item above it as
 * its parent. At either end of its part it stays.
 */
export function stepAgendaItem(
  items: readonly EventAgendaItem[],
  id: string,
  direction: "up" | "down",
): EventAgendaItem[] {
  const ordered = normalizeAgendaOutline(items);
  const index = ordered.findIndex((item) => item.id === id);
  const item = ordered[index];
  if (!item) return ordered;
  const section = agendaSectionOf(item);
  const inPart = (at: number) => {
    const other = ordered[at];
    return other !== undefined && agendaSectionOf(other) === section
      ? other
      : undefined;
  };
  let onto: EventAgendaItem | undefined;
  if (item.indented) {
    onto = inPart(direction === "up" ? index - 1 : index + 1);
  } else if (direction === "down") {
    onto = inPart(index + agendaBlock(ordered, index));
  } else if (index > 0 && inPart(index - 1)) {
    onto = inPart(topLevelIndex(ordered, index - 1));
  }
  return onto ? moveAgendaItem(ordered, id, onto.id) : ordered;
}

/** What the agenda says about tabling, on both apps (#6478). */
export const AGENDA_TABLED_COPY = {
  badge: "Tabled",
  mark: "Mark tabled",
  unmark: "Remove Tabled mark",
} as const;

/**
 * The agenda's progress once the meeting has started: tabled items are put
 * off, not left undone, so they leave the total and are counted apart
 * ("2 of 4 done · 1 tabled").
 */
export function agendaProgressLabel(
  items: readonly Pick<EventAgendaItem, "done" | "tabled">[],
): string {
  const tabled = items.filter((item) => item.tabled === true).length;
  const done = items.filter((item) => item.done && item.tabled !== true).length;
  const base = `${done} of ${items.length - tabled} done`;
  return tabled > 0 ? `${base} · ${tabled} tabled` : base;
}

/**
 * Whether `next` adds, removes, moves, rewords or re-nests an item of the
 * agenda's own part of `stored`, rather than only checking items off or
 * tabling them. Once a meeting has started its agenda is locked to
 * check-offs (Paul 2026-11-20, "lock agenda edits once the meeting has
 * started"): the API refuses any other change, and both apps stop offering
 * one. New business stays open (#6478), so a change confined to it, or an
 * item tabled or un-tabled anywhere, is not one.
 */
export function agendaItemsChanged(
  next: readonly Pick<
    EventAgendaItem,
    "id" | "text" | "indented" | "section"
  >[],
  stored: readonly Pick<
    EventAgendaItem,
    "id" | "text" | "indented" | "section"
  >[],
): boolean {
  const own = (
    items: readonly Pick<
      EventAgendaItem,
      "id" | "text" | "indented" | "section"
    >[],
  ) => items.filter((item) => agendaSectionOf(item) === "agenda");
  const after = own(next);
  const before = own(stored);
  return (
    after.length !== before.length ||
    after.some(
      (item, index) =>
        item.id !== before[index]?.id ||
        (item.indented === true) !== (before[index]?.indented === true) ||
        normalizeAgendaText(item.text) !==
          normalizeAgendaText(before[index]?.text ?? ""),
    )
  );
}

/**
 * A change refused because the meeting started meanwhile: the API's
 * `event.agenda_locked` message, and what both apps say for it.
 */
export const AGENDA_LOCKED_COPY =
  "The meeting has started, so its agenda can only be checked off now.";

/**
 * A save refused because another officer changed the agenda since this copy
 * was read (#6483): the API's `event.agenda_stale` message. The editor
 * re-applies its change to the new agenda and saves again on its own, so a
 * person reads this only when that retry is refused too.
 */
export const AGENDA_STALE_COPY =
  "Someone else changed this agenda at the same time. Check it and try your change again.";

/**
 * What New business says before anything is in it (#6478): it is where the
 * items raised at the meeting go, and it takes items before the start too.
 */
export const AGENDA_NEW_BUSINESS_EMPTY_COPY =
  "Items raised at the meeting go here";

/** Why an agenda's checkboxes wait, said where they are. */
export const AGENDA_CHECK_OFF_LOCKED_COPY =
  "Items can be checked off once the meeting starts.";

/**
 * The list with the entry at `from` moved to `to`, as a drag drops it. An
 * index off either end returns the list unchanged.
 */
export function reorderEventEntry<T>(
  items: readonly T[],
  from: number,
  to: number,
): T[] {
  if (
    from < 0 ||
    from >= items.length ||
    to < 0 ||
    to >= items.length ||
    from === to
  ) {
    return [...items];
  }
  const next = [...items];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/**
 * The agenda with the line still in its add field put on the end, when it
 * would be taken: a form's Create sends what was typed even if Return was
 * never pressed (both apps' New event Agenda row). A line the list would
 * refuse (too long, or a full list) is left out, as the field leaves it.
 */
export function agendaWithPending(
  agenda: readonly EventAgendaItem[],
  pending: string,
  newId: () => string,
): EventAgendaItem[] {
  const text = normalizeAgendaText(pending);
  if (!text || agendaProblem([...agenda, { text }])) return [...agenda];
  return [...agenda, { id: newId(), text, done: false }];
}

/**
 * The fields of an agenda item this build reads ({@link readEventAgenda}),
 * tied to {@link EventAgendaItem} so a field added there can't be missed
 * here (it would be copied back over an edit that cleared it). Any other
 * field on a stored item was added by a later release.
 */
const AGENDA_ITEM_FIELD_MAP = {
  id: true,
  text: true,
  done: true,
  tabled_from: true,
  added_by: true,
  from_message: true,
  indented: true,
  tabled: true,
  section: true,
} as const satisfies Record<keyof EventAgendaItem, true>;
const AGENDA_ITEM_FIELDS: ReadonlySet<string> = new Set(
  Object.keys(AGENDA_ITEM_FIELD_MAP),
);

/**
 * `next`, an agenda about to be saved, with every field this build can't
 * read put back on each item from the stored item of the same id (#5186).
 * The readers keep only the fields they know, and a save writes the list
 * whole, so without this a field a later release adds would be wiped by
 * the first save from a build that predates it. A field the item already
 * carries is never overwritten.
 */
export function withKeptAgendaFields(
  next: readonly EventAgendaItem[],
  stored: unknown,
): EventAgendaItem[] {
  if (!Array.isArray(stored)) return [...next];
  const extras = new Map<string, Record<string, unknown>>();
  for (const entry of stored) {
    if (!isRecord(entry) || typeof entry.id !== "string") continue;
    const unknown = Object.entries(entry).filter(
      ([key]) => !AGENDA_ITEM_FIELDS.has(key),
    );
    if (unknown.length > 0) extras.set(entry.id, Object.fromEntries(unknown));
  }
  if (extras.size === 0) return [...next];
  return next.map((item) => {
    const kept = extras.get(item.id);
    return kept ? ({ ...kept, ...item } as EventAgendaItem) : item;
  });
}

/**
 * `next`, a meeting's attachments about to be saved, with every stored entry
 * of a kind this build doesn't know put back (#5186), each just after the
 * stored entry before it that the list still holds (first, when none is).
 * {@link readFrappLinks} skips a kind added by a later release, so without
 * this the first save from an older build would delete it for everyone.
 * Only an unknown `kind` is kept: an entry of a known kind that doesn't read
 * is malformed and stays dropped.
 */
export function withKeptEventAttachments<T extends { id: string }>(
  next: readonly T[],
  stored: unknown,
): (T | Record<string, unknown>)[] {
  const result: (T | Record<string, unknown>)[] = [...next];
  if (!Array.isArray(stored)) return result;
  const known: ReadonlySet<string> = new Set(FRAPP_LINK_KINDS);
  let at = 0;
  for (const entry of stored) {
    if (!isRecord(entry)) continue;
    if (typeof entry.kind === "string" && !known.has(entry.kind)) {
      result.splice(at, 0, entry);
      at += 1;
      continue;
    }
    const held = result.findIndex((item) => item.id === entry.id);
    if (held >= 0) at = held + 1;
  }
  return result;
}

/**
 * How many of a meeting's stored attachments this build can't show
 * ({@link withKeptEventAttachments} keeps them): they still count toward
 * `FRAPP_LINKS_MAX`, so the Attach picker counts them too.
 */
export function hiddenEventAttachmentCount(stored: unknown): number {
  return withKeptEventAttachments([], stored).length;
}
