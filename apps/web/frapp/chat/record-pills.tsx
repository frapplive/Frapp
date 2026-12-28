"use client";

import {
  recordMentionShown,
  taskMentionShown,
  useNowDate,
  useRecordMention,
  useTaskMention,
  type LinkedMentionKind,
} from "@repo/hooks";
import { frappLinkWebHref } from "@repo/validation";
import { RecordPill } from "@repo/ui/web/record-pill";
import { taskPagePath } from "../tasks/task-paths";

/**
 * A task, an event or a document a message links, as a pill in its words. The
 * body holds only the record's token, so each reader asks for its name, and
 * one who can't open it reads "a task", which opens nothing.
 */
export function TaskPill({ taskId }: { taskId: string }) {
  const { data } = useTaskMention(taskId);
  // The shared clock, so a due turns late while the channel stays open.
  const { opens, ...shown } = taskMentionShown(data, useNowDate());
  return (
    <RecordPill
      symbol="done"
      href={opens ? taskPagePath(taskId) : undefined}
      {...shown}
    />
  );
}

const hrefOf = (kind: LinkedMentionKind, id: string) =>
  frappLinkWebHref(
    kind === "event"
      ? { kind, id, event_id: id }
      : { kind, id, document_id: id },
  );

export function LinkedPill({
  kind,
  id,
}: {
  kind: LinkedMentionKind;
  id: string;
}) {
  const { data } = useRecordMention({ kind, id });
  const { opens, ...shown } = recordMentionShown(kind, data, useNowDate());
  return (
    <RecordPill
      symbol={kind === "event" ? "calendar" : "document"}
      href={opens ? hrefOf(kind, id) : undefined}
      {...shown}
    />
  );
}
