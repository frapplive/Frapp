import {
  SCHEDULE_COPY,
  scheduledFailureCopy,
  scheduledMessageExtras,
  formatScheduledFor,
} from "@repo/hooks/scheduled-message-times";
import type { ScheduledMessage } from "@repo/hooks/use-scheduled-messages";
import type { MenuEntry } from "../menu/menu.model";
import type { RowTone } from "../row/row.model";
import type { SymbolName } from "../symbol/symbol.model";

export type ScheduledCountProps = {
  /** "2 scheduled messages · next tomorrow at 9:00 AM". */
  label: string;
  /** How many of them didn't send. */
  failed: number;
  /** Opens the list of them. */
  onOpen?: () => void;
};

/** Its words, how a screen reader hears them, and the mark before them. */
export function scheduledCountSaid({
  label,
  failed,
}: Pick<ScheduledCountProps, "label" | "failed">): {
  words: string;
  spoken: string;
  symbol: SymbolName;
} {
  const notSent = failed > 0 ? SCHEDULE_COPY.notSent(failed) : null;
  return {
    words: notSent ? `${label} · ${notSent}` : label,
    spoken: notSent ? `${label}, ${notSent}` : label,
    symbol: notSent ? "problem" : "time",
  };
}

/**
 * One of them as a row of the list: when it goes, then its words; one that
 * didn't send says why before them.
 */
export function scheduledRow(
  row: Pick<
    ScheduledMessage,
    | "send_at"
    | "content"
    | "attachments"
    | "reply_to_id"
    | "thread_root_id"
    | "status"
    | "failure_reason"
  >,
  now: Date,
) {
  const title = formatScheduledFor(new Date(row.send_at), now);
  const holds = [row.content.trim(), scheduledMessageExtras(row)].filter(
    (line): line is string => Boolean(line),
  );
  const why =
    row.status === "failed" ? scheduledFailureCopy(row.failure_reason) : null;
  const [meta, detail] = why ? [why, holds.join(" · ")] : holds;
  return {
    title,
    meta,
    metaTone: (why ? "bad" : "muted") as RowTone,
    detail: detail || undefined,
    // When it goes, and why one didn't, are read whole.
    wrap: true,
  };
}

/** What can be done with one of them. */
export function scheduledMenu({
  status,
  sending,
  onEdit,
  onSendNow,
  onDelete,
}: {
  status: ScheduledMessage["status"];
  sending: boolean;
  onEdit: () => void;
  onSendNow: () => void;
  onDelete: () => void;
}): MenuEntry[] {
  return [
    { label: SCHEDULE_COPY.edit, icon: "edit", onSelect: onEdit },
    // One that didn't send goes again through Edit, where an empty time
    // sends it at once.
    ...(status === "failed"
      ? []
      : [
          {
            label: SCHEDULE_COPY.sendNow,
            icon: "send" as const,
            disabled: sending,
            onSelect: onSendNow,
          },
        ]),
    "separator",
    {
      label: SCHEDULE_COPY.delete,
      icon: "delete",
      danger: true,
      onSelect: onDelete,
    },
  ];
}
