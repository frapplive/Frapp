"use client";

import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from "react";
import { SCHEDULE_COPY, type ScheduledMessage } from "@repo/hooks";
import {
  useScheduledEdit,
  useScheduledLine,
} from "@repo/hooks/use-scheduled-line";
import { Button } from "@repo/ui/web/button";
import { DayAndTime } from "@repo/ui/web/day-and-time";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "@repo/ui/web/dialog";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { Field, TextArea } from "@repo/ui/web/field";
import { Group } from "@repo/ui/web/group";
import { MoreMenu } from "@repo/ui/web/menu";
import { Popover } from "@repo/ui/web/popover";
import { Row } from "@repo/ui/web/row";
import {
  ScheduledCount,
  scheduledMenu,
  scheduledRow,
} from "@repo/ui/web/scheduled-count";
import { dismissToast, errorToast, toast } from "@repo/ui/web/toast";
import { FieldChips, fieldChipsStyle } from "./field-chips";
import { MentionList } from "./mention-list";
import { useMentionList } from "./use-mention-list";
import { ownOrigins } from "./own-link";

const TOASTS = { toast, errorToast, dismissToast };

/**
 * What the member has scheduled here (R15Messages, #4956): a line above the
 * box while there is any, "2 scheduled messages · next tomorrow at 9:00 AM"
 * with how many didn't send, which opens the list. Each row is its time, why
 * it didn't send where it didn't, in the bad colour, and its words;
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

  const entriesFor = (row: ScheduledMessage) =>
    scheduledMenu({
      status: row.status,
      sending,
      onEdit: () => {
        setOpen(false);
        setEditing(row);
      },
      onSendNow: () => sendNow(row.id),
      onDelete: () => {
        setOpen(false);
        setDeleting(row);
      },
    });

  return (
    <>
      {line ? (
        <div className="fr:mx-pane-pad fr:mt-2 fr:self-start">
          <Popover
            open={open}
            onOpenChange={setOpen}
            side="top"
            align="start"
            width="wide"
            label={SCHEDULE_COPY.list}
            trigger={<ScheduledCount {...line} />}
          >
            <p className="fr:m-0 fr:text-title fr:font-semibold">
              {SCHEDULE_COPY.list}
            </p>
            <div className="fr:mt-2 fr:max-h-picker-list fr:overflow-y-auto">
              <Group>
                {rows.map((row) => (
                  <Row
                    key={row.id}
                    {...scheduledRow(row, now)}
                    trailing={
                      <MoreMenu
                        label={SCHEDULE_COPY.moreFor}
                        entries={entriesFor(row)}
                        size="small"
                      />
                    }
                  />
                ))}
              </Group>
            </div>
            <p className="fr:m-0 fr:mt-2 fr:text-meta fr:text-text-muted">
              {SCHEDULE_COPY.listNote}
            </p>
          </Popover>
        </div>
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
            <Button
              label={SCHEDULE_COPY.cancel}
              variant="quiet"
              onClick={() => setDeleting(null)}
            />
            <Button
              label={SCHEDULE_COPY.delete}
              variant="danger"
              pending={removing}
              onClick={() => {
                if (deleting) remove(deleting.id, () => setDeleting(null));
              }}
            />
          </>
        }
      />
    </>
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
  const { opened, mentions, text, saving } = edit;
  const field = useRef<HTMLTextAreaElement | null>(null);
  const listId = useMemo(() => `scheduled-${row.id}-mentions`, [row.id]);
  const mention = useMentionList({
    field,
    text,
    write: edit.write,
    mentions,
    listId,
    edit: edit.reached,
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
            aria-controls={mention.popup?.controls}
            aria-activedescendant={mention.popup?.active}
            onKeyDown={onKeyDown}
            style={fieldChipsStyle(chips)}
          />
          <FieldChips
            field={field}
            words={text}
            chips={chips}
            roles={mentions.roles}
          />
          <MentionList list={mention} below />
        </div>
      </Field>
      <DayAndTime
        labels={SCHEDULE_COPY}
        date={edit.date}
        time={edit.time}
        days={opened.days}
        onDate={edit.setDate}
        onTime={edit.setTime}
        anchor={opened.parts.time || "09:00"}
        problem={edit.problem}
      />
      {edit.failed ? (
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {SCHEDULE_COPY.sendAtOnce}
        </p>
      ) : null}
      <div className="fr:flex fr:justify-end fr:gap-2">
        <DialogCancel label={SCHEDULE_COPY.cancel} />
        <Button
          label={SCHEDULE_COPY.save}
          type="submit"
          variant="main"
          pending={saving}
          unmet={edit.unmet}
        />
      </div>
    </form>
  );
}
