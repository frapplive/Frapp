"use client";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { ChevronRight, Clock, Pencil, Send, Trash2 } from "lucide-react";
import {
  formatScheduledFor,
  SCHEDULE_COPY,
  scheduleAtParts,
  scheduledFailureCopy,
  scheduledLine,
  scheduledMessageExtras,
  scheduledSoonestFirst,
  scheduleParts,
  scheduleTimeProblem,
  useDeleteScheduledMessage,
  useRecordMentionLabelFor,
  useScheduledMessages,
  useScheduleMessage,
  useSendScheduledMessageNow,
  useUpdateScheduledMessage,
  type ScheduledMessage,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import { mentionPicksIn, recordTokensAsLabels } from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import { Dialog } from "../ui/dialog";
import { Field, TextArea } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Popover } from "../ui/popover";
import { TimeField } from "../ui/time-field";
import { toast } from "../ui/toast";
import { attachmentRequestBody } from "@repo/chat-core/adapters";
import type { ComposerSendLater } from "./composer";
import { useComposerMentions } from "./composer-mentions";
import { MentionList, mentionOptionId, useMentionList } from "./mention-list";
import { ownOrigins } from "./own-link";

/**
 * Send later for a conversation's composer, or with `threadRootId` a
 * thread's reply box (#5005): the message, its files, its reply and its `@`
 * picks, scheduled for the time picked (`useScheduleMessage`).
 */
export function useComposerSendLater(
  channelId: string,
  offline: boolean,
  threadRootId: string | null = null,
): ComposerSendLater {
  const { mutateAsync } = useScheduleMessage();
  return useMemo(
    () => ({
      offline,
      schedule: async (send) => {
        await mutateAsync({
          channelId,
          content: send.text,
          sendAt: send.at,
          mentionPicks: send.mentionPicks,
          rolePicks: send.rolePicks,
          attachments: send.attachments.map(attachmentRequestBody),
          replyToId: send.replyToId,
          threadRootId,
        });
      },
    }),
    [channelId, mutateAsync, offline, threadRootId],
  );
}

/**
 * What the member has scheduled here (R15Messages, #4956): a line above the
 * box while there is any, "2 scheduled messages · next tomorrow at 9:00 AM"
 * with how many didn't send, which opens the list. Each row is its time, its
 * words on one line and, for one that didn't send, why, in the bad colour;
 * its More holds Edit, Send now (not for one that didn't send) and Delete.
 * Only the member sees them, and each posts as them at its time.
 *
 * With `threadRootId`, above a thread's reply box, only that thread's
 * (#5005). The line shows wherever the member reads the conversation, even
 * where they can't post now, so what they scheduled before can still be
 * changed or deleted.
 */
export function ScheduledLine({
  channelId,
  threadRootId = null,
}: {
  channelId: string;
  threadRootId?: string | null;
}) {
  const { data } = useScheduledMessages(channelId, threadRootId);
  const rows = useMemo(() => scheduledSoonestFirst(data ?? []), [data]);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduledMessage | null>(null);
  const [deleting, setDeleting] = useState<ScheduledMessage | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const sendNow = useSendScheduledMessageNow();
  const remove = useDeleteScheduledMessage();
  const now = new Date();
  const line = scheduledLine(rows, now);

  const entriesFor = (row: ScheduledMessage): MenuEntry[] => [
    {
      label: SCHEDULE_COPY.edit,
      icon: <Pencil />,
      onSelect: () => {
        setOpen(false);
        setEditing(row);
      },
    },
    // A message that didn't send goes again through Edit, where an empty
    // time sends it at once.
    ...(row.status === "failed"
      ? []
      : [
          {
            label: SCHEDULE_COPY.sendNow,
            icon: <Send />,
            disabled: sendNow.isPending,
            onSelect: () => {
              setProblem(null);
              sendNow.mutate(row.id, {
                onSuccess: () => toast({ line: SCHEDULE_COPY.sent }),
                onError: (error) =>
                  setProblem(
                    `${SCHEDULE_COPY.couldntSend}. ${errorCopy(error)}`,
                  ),
              });
            },
          },
        ]),
    "separator",
    {
      label: SCHEDULE_COPY.delete,
      icon: <Trash2 />,
      danger: true,
      onSelect: () => {
        setOpen(false);
        setDeleting(row);
      },
    },
  ];

  return (
    <>
      {line ? (
        <Popover
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            if (!next) setProblem(null);
          }}
          side="top"
          align="start"
          label={SCHEDULE_COPY.list}
          trigger={
            <button
              type="button"
              data-scheduled-line=""
              className={cn(
                "fr:mx-pane-pad fr:mt-2 fr:flex fr:cursor-pointer fr:items-center fr:gap-1.5 fr:self-start fr:rounded-bar fr:border-0 fr:bg-transparent fr:p-0 fr:text-meta fr:text-text-muted fr:hover:text-text fr:[&>svg]:size-icon-small",
                FOCUS_CLASS,
              )}
            >
              <Clock aria-hidden="true" />
              <span>{line.label}</span>
              {line.failed > 0 ? (
                <span className="fr:text-bad">
                  · {SCHEDULE_COPY.notSent(line.failed)}
                </span>
              ) : null}
              <ChevronRight aria-hidden="true" />
            </button>
          }
        >
          <p className="fr:m-0 fr:text-title fr:font-semibold">
            {SCHEDULE_COPY.list}
          </p>
          {problem ? (
            <p role="alert" className="fr:m-0 fr:mt-1 fr:text-meta fr:text-bad">
              {problem}
            </p>
          ) : null}
          <ul className="fr:m-0 fr:mt-2 fr:flex fr:max-h-picker-list fr:list-none fr:flex-col fr:overflow-y-auto fr:p-0">
            {rows.map((row) => (
              <ScheduledRow
                key={row.id}
                row={row}
                now={now}
                entries={entriesFor(row)}
              />
            ))}
          </ul>
          <p className="fr:m-0 fr:mt-2 fr:text-meta fr:text-text-muted">
            {SCHEDULE_COPY.listNote}
          </p>
        </Popover>
      ) : null}
      <Dialog
        open={editing !== null}
        onOpenChange={(next) => (next ? undefined : setEditing(null))}
        title={SCHEDULE_COPY.editTitle}
      >
        {/* Mounted while open, so each opening starts from what is saved. */}
        {editing ? (
          <EditScheduled row={editing} onClose={() => setEditing(null)} />
        ) : null}
      </Dialog>
      <Dialog
        open={deleting !== null}
        onOpenChange={(next) => (next ? undefined : setDeleting(null))}
        title={SCHEDULE_COPY.deleteTitle}
        line={SCHEDULE_COPY.deleteLine}
        actions={
          <>
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              {SCHEDULE_COPY.cancel}
            </Button>
            <Button
              variant="danger"
              pending={remove.isPending}
              onClick={() => {
                if (!deleting) return;
                remove.mutate(deleting.id, {
                  onSuccess: () => setDeleting(null),
                  onError: (error) => {
                    setDeleting(null);
                    toast({
                      line: `${SCHEDULE_COPY.couldntDelete}. ${errorCopy(error)}`,
                      lasting: true,
                    });
                  },
                });
              }}
            >
              {SCHEDULE_COPY.delete}
            </Button>
          </>
        }
      />
    </>
  );
}

/** One scheduled message in the list: when, what, and why it didn't send. */
function ScheduledRow({
  row,
  now,
  entries,
}: {
  row: ScheduledMessage;
  now: Date;
  entries: MenuEntry[];
}) {
  const extras = scheduledMessageExtras(row);
  return (
    <li
      data-scheduled-row={row.status}
      className="fr:flex fr:min-h-row fr:items-center fr:gap-2.5 fr:py-1.5"
    >
      <div className="fr:min-w-0 fr:flex-1">
        <p className="fr:m-0 fr:text-label fr:font-medium">
          {formatScheduledFor(new Date(row.send_at), now)}
        </p>
        {row.content.trim() ? (
          <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
            {row.content}
          </p>
        ) : null}
        {extras ? (
          <p className="fr:m-0 fr:truncate fr:text-meta fr:text-text-muted">
            {extras}
          </p>
        ) : null}
        {row.status === "failed" ? (
          <p className="fr:m-0 fr:text-meta fr:text-bad">
            {scheduledFailureCopy(row.failure_reason)}
          </p>
        ) : null}
      </div>
      <MoreMenu label={SCHEDULE_COPY.moreFor} entries={entries} size="small" />
    </li>
  );
}

/**
 * A scheduled message's words and time, changed in a dialog. The field has
 * the composer's `@` list, and the picks ride the save (#3835): this edit's
 * own first, then the stored ones, so a typo fix keeps its mentions reaching
 * the members picked; a role picked here goes by its id (#7614). One that
 * didn't send opens with its time empty, and left empty it goes as soon as
 * it is saved.
 */
function EditScheduled({
  row,
  onClose,
}: {
  row: ScheduledMessage;
  onClose: () => void;
}) {
  const update = useUpdateScheduledMessage();
  const failed = row.status === "failed";
  const linkLabelFor = useRecordMentionLabelFor();
  const [opened] = useState(() => {
    const shown = recordTokensAsLabels(
      row.content,
      linkLabelFor,
      undefined,
      ownOrigins(),
    );
    return {
      text: shown.text,
      seed: { scope: scope(row.id), tasks: shown.picks },
      parts: failed
        ? { date: "", time: "" }
        : scheduleParts(new Date(row.send_at)),
    };
  });
  const [text, setText] = useState(opened.text);
  const [date, setDate] = useState(opened.parts.date);
  const [time, setTime] = useState(opened.parts.time);
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement | null>(null);
  const listId = useMemo(() => `scheduled-${row.id}-mentions`, [row.id]);
  const mentions = useComposerMentions(row.channel_id);
  const mention = useMentionList({
    field,
    text,
    write: (next) => {
      setError(null);
      setText(next);
    },
    mentions,
    scope: scope(row.id),
    seed: opened.seed,
  });
  // Only both empty: a failed message sends as soon as it is saved.
  const sendAtOnce = failed && !date && !time;
  const at = scheduleAtParts(date, time);
  const problem = sendAtOnce ? null : scheduleTimeProblem(at, new Date());
  const timeChanged = date !== opened.parts.date || time !== opened.parts.time;
  // Files go with or without words; the words are all a text message has.
  const empty = text.trim() === "" && row.attachments.length === 0;

  const save = () => {
    if (problem || empty || update.isPending) return;
    const changedText = text !== opened.text;
    update.mutate(
      {
        id: row.id,
        ...(changedText
          ? {
              content: mention.bodyFor(text),
              mentionPicks: mentionPicksIn(text, [
                ...mention.picksFor(text),
                ...(row.mention_picks ?? []),
              ]),
              rolePicks: mention.rolePicksFor(text),
            }
          : {}),
        ...(timeChanged && !sendAtOnce ? { sendAt: at } : {}),
      },
      {
        onSuccess: () => {
          mention.clearPicks();
          onClose();
        },
        onError: (failure) =>
          setError(`${SCHEDULE_COPY.couldntSave}. ${errorCopy(failure)}`),
      },
    );
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (mention.onKeyDown(event)) return;
    // Enter saves, as a message's edit does; Shift+Enter is a new line.
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      save();
    }
  };

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <Field label={SCHEDULE_COPY.message}>
        <div className="fr:relative">
          <TextArea
            ref={field}
            value={text}
            readOnly={update.isPending}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              mention.typed(event.target.value, event.target.selectionEnd);
              setError(null);
              setText(event.target.value);
            }}
            {...mention.fieldProps}
            aria-autocomplete="list"
            aria-controls={mention.open ? listId : undefined}
            aria-activedescendant={
              mention.activeRow
                ? mentionOptionId(listId, mention.activeRow)
                : undefined
            }
            onKeyDown={onKeyDown}
          />
          {mention.open ? (
            <MentionList
              id={listId}
              rows={mention.rows}
              current={mention.current}
              mentions={mentions}
              onPick={mention.pick}
              below
            />
          ) : null}
        </div>
      </Field>
      <div className="fr:flex fr:gap-3">
        <Field label={SCHEDULE_COPY.date} className="fr:flex-1">
          <DateField value={date || null} onChange={setDate} />
        </Field>
        <Field
          label={SCHEDULE_COPY.time}
          className="fr:flex-1"
          error={date && time ? problem : null}
        >
          <TimeField
            value={time || null}
            onChange={setTime}
            anchor={opened.parts.time || "09:00"}
          />
        </Field>
      </div>
      {failed ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {SCHEDULE_COPY.sendAtOnce}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
          {error}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end fr:gap-2">
        <Button type="button" variant="quiet" onClick={onClose}>
          {SCHEDULE_COPY.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          pending={update.isPending}
          unmet={empty ? SCHEDULE_COPY.empty : problem}
        >
          {SCHEDULE_COPY.save}
        </Button>
      </div>
    </form>
  );
}

/** A scheduled message's edit holds its own `@` picks. */
function scope(id: string): string {
  return `scheduled:${id}`;
}
