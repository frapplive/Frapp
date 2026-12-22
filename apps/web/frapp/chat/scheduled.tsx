"use client";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import {
  formatScheduledFor,
  SCHEDULE_COPY,
  scheduledFailureCopy,
  scheduledMessageExtras,
  type ScheduledMessage,
} from "@repo/hooks";
import {
  useScheduledEdit,
  useScheduledLine,
} from "@repo/hooks/use-scheduled-line";
import {
  editMentionPicks,
  type MentionPick,
  type MentionRolePick,
} from "@repo/validation";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { DateField } from "../ui/date-field";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextArea } from "../ui/field";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu, type MenuEntry } from "../ui/menu";
import { Popover } from "../ui/popover";
import { S } from "../ui/symbol";
import { TimeField } from "../ui/time-field";
import { dismissToast, errorToast, toast } from "../ui/toast";
import { useComposerMentions } from "./composer-mentions";
import { FieldChips, fieldChipsStyle } from "./field-chips";
import { MentionList, mentionOptionId, useMentionList } from "./mention-list";
import { ownOrigins } from "./own-link";

const TOASTS = { toast, errorToast, dismissToast };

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
  const { rows, now, line, sendNow, sending, remove, removing } =
    useScheduledLine(channelId, threadRootId, TOASTS);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ScheduledMessage | null>(null);
  const [deleting, setDeleting] = useState<ScheduledMessage | null>(null);

  const entriesFor = (row: ScheduledMessage): MenuEntry[] => [
    {
      label: SCHEDULE_COPY.edit,
      icon: <S.edit />,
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
            icon: <S.messages />,
            disabled: sending,
            onSelect: () => sendNow(row.id),
          },
        ]),
    "separator",
    {
      label: SCHEDULE_COPY.delete,
      icon: <S.delete />,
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
          onOpenChange={setOpen}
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
              <S.time aria-hidden="true" />
              <span>{line.label}</span>
              {line.failed > 0 ? (
                <span className="fr:text-bad">
                  · {SCHEDULE_COPY.notSent(line.failed)}
                </span>
              ) : null}
              <S.open aria-hidden="true" />
            </button>
          }
        >
          <p className="fr:m-0 fr:text-title fr:font-semibold">
            {SCHEDULE_COPY.list}
          </p>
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
              pending={removing}
              onClick={() => {
                if (deleting) remove(deleting.id, () => setDeleting(null));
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
 * the composer's `@` list; what it saves is `useScheduledEdit`.
 */
function EditScheduled({
  row,
  onClose,
}: {
  row: ScheduledMessage;
  onClose: () => void;
}) {
  const edit = useScheduledEdit(row, ownOrigins());
  const { opened, text, saving } = edit;
  const field = useRef<HTMLTextAreaElement | null>(null);
  const listId = useMemo(() => `scheduled-${row.id}-mentions`, [row.id]);
  const mentions = useComposerMentions(row.channel_id);
  // The people and roles it already reaches stay picks, drawn as chips and
  // kept on save (#8371): read once the chapter's names are here.
  const [links] = useState(() => ({
    scope: scope(row.id),
    tasks: opened.links,
  }));
  const [seed, setSeed] = useState<
    typeof links & {
      people?: readonly MentionPick[];
      roles?: readonly MentionRolePick[];
    }
  >(links);
  if (
    seed === links &&
    mentions &&
    (mentions.members.length > 0 || mentions.roles.length > 0)
  ) {
    setSeed({
      ...links,
      ...editMentionPicks(
        opened.text,
        { people: row.mention_picks },
        { members: mentions.members, roles: mentions.roles },
      ),
    });
  }
  const mention = useMentionList({
    field,
    text,
    write: edit.write,
    mentions,
    scope: scope(row.id),
    seed,
  });
  // Its picked @s drawn as the chips the message draws, as in the composer;
  // while it saves, the field draws its own words, muted.
  const chips = saving ? [] : mention.chipsIn(text);
  useDialogChanged(edit.changed);
  useDialogBusy(saving);

  const save = () =>
    edit.save(mention, () => {
      mention.clearPicks();
      onClose();
    });
  useFailureToast(edit.failure, {
    track: "Scheduled messages: edit failed",
    retry: save,
  });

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
            readOnly={saving}
            onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
              mention.typed(event.target.value, event.target.selectionEnd);
              edit.write(event.target.value);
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
            style={fieldChipsStyle(chips)}
          />
          <FieldChips
            field={field}
            words={text}
            chips={chips}
            roles={mentions?.roles ?? []}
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
          <DateField
            value={edit.date || null}
            min={opened.days.first}
            max={opened.days.last}
            onChange={edit.setDate}
          />
        </Field>
        <Field
          label={SCHEDULE_COPY.time}
          className="fr:flex-1"
          error={edit.date && edit.time ? edit.problem : null}
        >
          <TimeField
            value={edit.time || null}
            onChange={edit.setTime}
            anchor={opened.parts.time || "09:00"}
          />
        </Field>
      </div>
      {edit.failed ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {SCHEDULE_COPY.sendAtOnce}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end fr:gap-2">
        <DialogCancel>{SCHEDULE_COPY.cancel}</DialogCancel>
        <Button
          type="submit"
          variant="main"
          pending={saving}
          unmet={edit.unmet}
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
