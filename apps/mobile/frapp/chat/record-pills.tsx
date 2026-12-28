import {
  recordMentionShown,
  taskMentionShown,
  useNowDate,
  useRecordMention,
  useTaskMention,
  type LinkedMentionKind,
} from "@repo/hooks";
import { recordMentionToken } from "@repo/validation";
import { RecordPill } from "@repo/ui/phone/record-pill";
import { openBodyLink } from "./open-link";

/**
 * A task, an event or a document a message links, as a pill in its words. The
 * body holds only the record's token, so each reader asks for its name, and
 * one who can't open it reads "a task", which opens nothing. The row offers
 * the same as one of its actions (`collectLinks` in `message-body.tsx`).
 */
export function TaskPill({
  taskId,
  onHold,
}: {
  taskId: string;
  onHold?: () => void;
}) {
  const { data } = useTaskMention(taskId);
  // The shared clock, so a due turns late while the channel stays open.
  const { opens, ...shown } = taskMentionShown(data, useNowDate());
  return (
    <RecordPill
      symbol="done"
      onOpen={opens ? opener("task", taskId) : undefined}
      onHold={onHold}
      {...shown}
    />
  );
}

export function LinkedPill({
  kind,
  id,
  onHold,
}: {
  kind: LinkedMentionKind;
  id: string;
  onHold?: () => void;
}) {
  const { data } = useRecordMention({ kind, id });
  const { opens, ...shown } = recordMentionShown(kind, data, useNowDate());
  return (
    <RecordPill
      symbol={kind === "event" ? "calendar" : "document"}
      onOpen={opens ? opener(kind, id) : undefined}
      onHold={onHold}
      {...shown}
    />
  );
}

const opener = (kind: LinkedMentionKind | "task", id: string) => () =>
  openBodyLink(recordMentionToken(kind, id));
