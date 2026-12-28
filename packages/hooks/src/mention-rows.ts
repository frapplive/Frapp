import {
  ASK_COPY,
  COMPOSER_WORDS,
  mentionRoleHint,
  peopleCountLabel,
  reservedMentionName,
  roleColorOrNull,
  type MentionPickerRow,
} from "@repo/validation";
import type {
  ComposerMentions,
  MentionMemberRow,
  MentionRoleRow,
} from "./composer-mentions";
import type { MemberAvatarTint } from "./member-avatar-color";
import { recordMentionFact, type RecordMentionOption } from "./record-mentions";
import { taskMentionFacts } from "./task-mentions";

/** A row of the list `@` or `+` opens over a message's words. */
export type MentionRow =
  MentionPickerRow<MentionMemberRow, MentionRoleRow> | RecordMentionOption;

/** A row of the `+` list: an event, a task or a document. */
export const isRecordRow = (row: MentionRow): row is RecordMentionOption =>
  row.kind === "task" || row.kind === "event" || row.kind === "document";

/** What a `+` row picks: the record, and the name its label is written from. */
export function recordOf(row: RecordMentionOption): {
  id: string;
  name: string;
} {
  switch (row.kind) {
    case "task":
      return { id: row.task.id, name: row.task.title };
    case "event":
      return { id: row.event.id, name: row.event.name };
    case "document":
      return { id: row.document.id, name: row.document.title };
  }
}

export const mentionRowKey = (row: MentionRow) =>
  row.kind === "member"
    ? `member-${row.member.user_id}`
    : row.kind === "role"
      ? `role-${row.role.role_id}`
      : isRecordRow(row)
        ? `${row.kind}-${recordOf(row).id}`
        : "ask";

/** What a row shows, on both apps. */
export interface MentionRowSaid {
  key: string;
  /** Frapp's own row, which wears its mark as its name and has no lead. */
  asks: boolean;
  lead?:
    | { face: { src: string | null; tint: MemberAvatarTint | null } }
    | {
        symbol: "people" | "event" | "task" | "document";
        /** A role's color, by its chip's rule, so the row and chip agree. */
        tint?: string;
      };
  label: string;
  /** The quiet words at its end: a person's title, a role's reach. */
  after?: string;
  /** And under it: who has a task and its day, which leave its name the row. */
  detail?: string;
  /** A task that is done. */
  quiet?: boolean;
  /** A task past its due. */
  late?: boolean;
  /** A line stands over it: the first role after the people. */
  ruled: boolean;
}

/** How many a role reaches; `@everyone` and `@here` say who instead. */
const reachOf = ({ name, kind, group_kind, member_count }: MentionRoleRow) =>
  reservedMentionName(name) === null && typeof member_count === "number"
    ? peopleCountLabel(member_count)
    : mentionRoleHint(name, kind, group_kind);

function rowSaid(
  row: MentionRow,
  mentions: ComposerMentions | null | undefined,
  now: Date,
): Omit<MentionRowSaid, "key" | "asks" | "ruled"> {
  switch (row.kind) {
    case "ask":
      // What picking it does, said before it is picked (#7370).
      return { label: row.label, after: ASK_COPY.mention_hint };
    case "member": {
      const { user_id, display_name, avatar_url } = row.member;
      return {
        lead: {
          face: {
            src: avatar_url ?? mentions?.avatarFor(user_id) ?? null,
            tint: mentions?.avatarTintFor(user_id) ?? null,
          },
        },
        label: display_name,
        after: mentions?.titleOf(user_id) ?? undefined,
      };
    }
    case "role":
      return {
        lead: {
          symbol: "people",
          tint: roleColorOrNull(row.role.color) ?? undefined,
        },
        label: row.role.name,
        after: reachOf(row.role) ?? undefined,
      };
    case "task": {
      const facts = taskMentionFacts(row.task, now);
      return {
        lead: { symbol: "task" },
        label: row.task.title,
        detail: facts.map(({ text }) => text).join(" · "),
        quiet: Boolean(row.task.done),
        late: facts.some(({ overdue }) => overdue),
      };
    }
    case "event":
      return {
        lead: { symbol: "event" },
        label: row.event.name,
        detail:
          recordMentionFact("event", row.event.start_time, now) ?? undefined,
      };
    case "document":
      return {
        lead: { symbol: "document" },
        label: row.document.title,
        detail: recordMentionFact("document", null, now) ?? undefined,
      };
  }
}

/** The list's name, and what each of its rows shows. */
export function mentionListSaid(
  rows: readonly MentionRow[],
  mentions: ComposerMentions | null | undefined,
  on: { tasks: boolean; events: boolean; documents: boolean },
  now: Date,
): { label: string; rows: MentionRowSaid[] } {
  // The `+` list is named for the kinds the chapter has on.
  const kinds = (["event", "task", "document"] as const).filter(
    (kind) => on[`${kind}s`],
  );
  const before = (index: number) => rows[index - 1]?.kind;
  return {
    label:
      rows[0] && isRecordRow(rows[0])
        ? COMPOSER_WORDS.linkList(kinds)
        : COMPOSER_WORDS.mentionList,
    rows: rows.map((row, index) => ({
      key: mentionRowKey(row),
      asks: row.kind === "ask",
      ...rowSaid(row, mentions, now),
      ruled: row.kind === "role" && index > 0 && before(index) !== "role",
    })),
  };
}
