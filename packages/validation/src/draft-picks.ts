/**
 * The `@` and `+` picks a chat draft holds, kept with its words (#6844).
 *
 * A pick is a label in the draft's text (`@Jane Doe`, `+Book the venue`) plus
 * who or what it names, held beside the text until the send. A draft's words
 * are stored so they outlive the page or the app; its picks are stored in the
 * same record, so the two can't part. A `+` label that came back without its
 * pick would send as plain words that link nothing, with no name for the
 * server to fall back on as an `@` has.
 */

import {
  mentionPicksIn,
  readMentionPicks,
  readPickEntries,
  readRolePicks,
  rolePicksIn,
  type MentionPick,
  type MentionRolePick,
} from "./mentions";
import {
  RECORD_MENTION_KINDS,
  wholeLabelCount,
  type RecordMentionKind,
  type RecordMentionPick,
} from "./record-mention";

/**
 * What a draft picked: members from the `@` list, and from the `+` list the
 * records it links (a task, and in the new chat an event or a document).
 * One shape for both apps' stores; the phone's composer, which links tasks
 * alone, reads and writes its `TaskMentionPick`s as the `task` links.
 */
export interface DraftPicks {
  /** Newest first, one per label (`withMentionPick`). */
  readonly people: readonly MentionPick[];
  /** One per pick, in the order made (`withNewRecordPick`). */
  readonly links: readonly RecordMentionPick[];
  /**
   * The roles, tiers and groups picked from the `@` list, by id (#7614):
   * newest first, one per label (`withRolePick`). Left out by a draft that
   * picked none, and by a record from before role picks.
   */
  readonly roles?: readonly MentionRolePick[];
}

/** A draft with nothing picked. */
export const NO_DRAFT_PICKS: DraftPicks = Object.freeze({
  people: Object.freeze([]),
  links: Object.freeze([]),
});

/** Whether anything is picked. */
export function hasDraftPicks(picks: DraftPicks): boolean {
  return (
    picks.people.length > 0 ||
    picks.links.length > 0 ||
    (picks.roles?.length ?? 0) > 0
  );
}

/**
 * Most `+` picks a stored draft is read with: far past what a message can
 * mention, so it only bounds a damaged record. Past it the newest stay, as
 * everywhere a label's picks are thinned (`withNewRecordPick`).
 */
const DRAFT_LINK_PICKS_MAX = 50;

const isRecordKind = (kind: unknown): kind is RecordMentionKind =>
  (RECORD_MENTION_KINDS as readonly unknown[]).includes(kind);

/**
 * A stored draft's picks, read leniently: anything that isn't the shape reads
 * as nothing picked, entry by entry, and nothing here throws. So a record
 * from an older build, or one damaged in storage, is a draft of plain words.
 */
export function draftPicksFrom(value: unknown): DraftPicks {
  if (!value || typeof value !== "object") return NO_DRAFT_PICKS;
  const { people, links, roles } = value as Record<string, unknown>;
  // A link of a kind this build doesn't know is left out, as any entry that
  // isn't a pick is: its label then sends as the words written.
  const readLinks: RecordMentionPick[] = (
    Array.isArray(links) ? (links as unknown[]) : []
  )
    .flatMap((entry) => {
      const [read] = readPickEntries([entry], "id");
      const kind = (entry as { kind?: unknown } | null)?.kind;
      return read && isRecordKind(kind)
        ? [{ kind, id: read.id, label: read.label }]
        : [];
    })
    .slice(-DRAFT_LINK_PICKS_MAX);
  const readPeople = readMentionPicks(people);
  const readRoles = readRolePicks(roles);
  if (
    readPeople.length === 0 &&
    readLinks.length === 0 &&
    readRoles.length === 0
  ) {
    return NO_DRAFT_PICKS;
  }
  return readRoles.length > 0
    ? { people: readPeople, links: readLinks, roles: readRoles }
    : { people: readPeople, links: readLinks };
}

/**
 * The picks `body` still holds, which is what a stored draft keeps: a member
 * whose label is still read as an `@` there (`mentionPicksIn`), and a link
 * whose label still stands whole (`wholeLabelCount`). Where a label stands
 * fewer times than it was picked, the newest picks of it stay, in the order
 * made, as `withNewRecordPick` keeps them.
 */
export function draftPicksIn(body: string, picks: DraftPicks): DraftPicks {
  if (!hasDraftPicks(picks)) return NO_DRAFT_PICKS;
  const room = new Map<string, number>();
  const links: RecordMentionPick[] = [];
  for (let i = picks.links.length - 1; i >= 0; i--) {
    const pick = picks.links[i]!;
    const left = room.get(pick.label) ?? wholeLabelCount(body, pick.label);
    if (left === 0) continue;
    room.set(pick.label, left - 1);
    links.unshift({ kind: pick.kind, id: pick.id, label: pick.label });
  }
  const people = mentionPicksIn(body, picks.people);
  const roles = rolePicksIn(body, picks.roles ?? []);
  if (people.length === 0 && links.length === 0 && roles.length === 0) {
    return NO_DRAFT_PICKS;
  }
  return roles.length > 0 ? { people, links, roles } : { people, links };
}

/** A draft as a store answers it: its words and the picks in them. */
export interface StoredDraft {
  body: string;
  picks: DraftPicks;
}

/** What a store answers where no draft is kept. */
export const NO_STORED_DRAFT: StoredDraft = Object.freeze({
  body: "",
  picks: NO_DRAFT_PICKS,
});

/**
 * What a store writes for a draft, on either app: the words, and with them
 * only the picks they still hold ({@link draftPicksIn}), left out when there
 * are none. The one rule for both stores, so neither can keep a pick its
 * words don't.
 */
export function storedDraftRecord(
  body: string,
  picks: DraftPicks,
): { body: string; picks?: DraftPicks } {
  const held = draftPicksIn(body, picks);
  return hasDraftPicks(held) ? { body, picks: held } : { body };
}

/**
 * A stored draft read back, leniently: a record without words is no draft,
 * and its picks are read by {@link draftPicksFrom}.
 */
export function storedDraftFrom(record: unknown): StoredDraft {
  if (!record || typeof record !== "object") return NO_STORED_DRAFT;
  const { body, picks } = record as Record<string, unknown>;
  if (typeof body !== "string" || !body) return NO_STORED_DRAFT;
  return { body, picks: draftPicksFrom(picks) };
}

/** The task links in a draft's picks, as the phone's composer keeps them. */
export function taskPicksOf(
  picks: DraftPicks,
): { task_id: string; label: string }[] {
  return picks.links
    .filter((pick) => pick.kind === "task")
    .map((pick) => ({ task_id: pick.id, label: pick.label }));
}

/**
 * `picks` with its task links replaced by `tasks`, for a composer that links
 * tasks alone. Links of another kind are kept, ahead of the tasks.
 */
export function withTaskPicks(
  picks: DraftPicks,
  tasks: readonly { task_id: string; label: string }[],
): DraftPicks {
  return {
    ...picks,
    links: [
      ...picks.links.filter((pick) => pick.kind !== "task"),
      ...tasks.map((pick) => ({
        kind: "task" as const,
        id: pick.task_id,
        label: pick.label,
      })),
    ],
  };
}
