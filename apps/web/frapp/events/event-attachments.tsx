"use client";

import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { sharedDocumentCard } from "@repo/hooks/composer-form-cards";
import { titleFromFilename } from "@repo/hooks/document-file-upload";
import type { EventAgenda } from "@repo/hooks/event-agenda";
import { EVENT_ATTACHMENT_WORDS } from "@repo/hooks/event-attachment-words";
import {
  ATTACHMENT_ACTION_LABELS,
  attachmentMenu,
  useEventAttachments,
  type AttachmentAction,
  type AttachmentRow,
  type AttachmentUpload,
} from "@repo/hooks/event-attachments";
import type { EventPage } from "@repo/hooks/event-page";
import {
  FRAPP_LINK_COPY,
  FRAPP_LINK_TITLE_MAX,
  MAX_UPLOAD_LABEL,
  TOAST_UNDO_WORD,
  acceptAttribute,
  frappLinkWebHref,
  inspectUploadFile,
  moreLabel,
} from "@repo/validation";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import {
  copyAddress,
  copyPageLink,
  useDownloadFile,
} from "../resources/file-jobs";
import { FileDetails } from "../resources/resource-details";
import { Button } from "@repo/ui/web/button";
import { cn } from "../ui/cn";
import { Dialog, DialogCancel } from "@repo/ui/web/dialog";
import { FactSymbol } from "@repo/ui/web/word-mark";
import { Field, TextField } from "@repo/ui/web/field";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { MoreMenu, type MenuEntry } from "@repo/ui/web/menu";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Group } from "@repo/ui/web/group";
import { Row } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Spinner } from "@repo/ui/web/spinner";
import { Symbol, type SymbolName } from "@repo/ui/web/symbol";
import { errorToast, toast } from "@repo/ui/web/toast";
import { AttachPanel } from "./attach-panel";
import { AttachmentLead } from "./attachment-lead";
import { useSendEventFile, type EventFile } from "./send-event-file";

type Ready = Extract<EventPage, { status: "ready" }>;

const ACTION_ICONS: Record<AttachmentAction, SymbolName> = {
  download: "download",
  "send-in-chat": "message",
  "copy-link": "link",
  details: "details",
  rename: "edit",
  remove: "close",
};

const SAY = {
  failed: (line: string, track: string, again?: () => void) =>
    errorToast({ line, track, retry: again }),
  undo: (line: string, track: string, onUndo: () => void) =>
    toast({
      line,
      track,
      action: { label: TOAST_UNDO_WORD, onAction: onUndo },
    }),
};

/**
 * What is attached to an event (#7924, #7974; `spec/behavior/events.md`
 * § Agenda and attachments), under its head: a row each, its kind's symbol,
 * its live name and what it is. A web link opens in a new tab, a record its
 * page; one the reader can't open is a lock with nothing to press. A row's
 * "..." holds what can be done with it. Whoever may edit the event has
 * Attach on the heading, or a row of its own while nothing is attached.
 *
 * What it holds and every change is `useEventAttachments`
 * (`@repo/hooks/event-attachments`), which the phone draws too.
 */
export function EventAttachments({
  page,
  agenda,
}: {
  page: Ready;
  agenda: EventAgenda;
}) {
  const attachments = useEventAttachments<EventFile>(page, agenda, {
    hold: usePaidWriteHold().hold,
    send: useSendEventFile(),
    say: SAY,
  });
  const [open, setOpen] = useState(false);
  const [asked, setAsked] = useState<{
    action: "send-in-chat" | "details" | "rename";
    row: AttachmentRow;
  } | null>(null);
  const picked = useRef<HTMLInputElement>(null);
  const download = useDownloadFile();
  const { rows, uploads, canEdit, count } = attachments;
  if (!attachments.shown) return null;

  const act = (action: AttachmentAction, row: AttachmentRow) => {
    switch (action) {
      case "download":
        if (row.link.kind === "document") download(row.link.document_id);
        return;
      case "copy-link":
        if (row.link.kind === "link") copyAddress(row.link.url);
        else copyPageLink(frappLinkWebHref(row.link));
        return;
      case "remove":
        attachments.remove(row);
        return;
      default:
        setAsked({ action, row });
    }
  };
  const entries = (row: AttachmentRow): MenuEntry[] =>
    attachmentMenu(row.actions, (action, label) => ({
      label,
      track: `Attachment: ${action}`,
      icon: ACTION_ICONS[action],
      onSelect: () => act(action, row),
    }));

  const add = (file: File) => {
    const read = inspectUploadFile("document", file);
    if (!read.ok) {
      errorToast({
        line:
          read.reason === "size"
            ? EVENT_ATTACHMENT_WORDS.tooLarge(file.name, MAX_UPLOAD_LABEL)
            : EVENT_ATTACHMENT_WORDS.wrongType(file.name),
        track: `event-attachments: refused, ${read.reason}`,
      });
      return;
    }
    attachments.upload(
      { file },
      titleFromFilename(file.name),
      read.contentType,
    );
  };

  const attach = (trigger: ReactNode, align: "start" | "end") => (
    <Popover
      label={FRAPP_LINK_COPY.attach}
      align={align}
      open={open}
      onOpenChange={setOpen}
      trigger={trigger}
      padded={false}
      className="fr:p-2.5"
    >
      <AttachPanel
        attachments={attachments}
        eventId={page.event.id}
        onUpload={() => picked.current?.click()}
        onDone={() => setOpen(false)}
      />
    </Popover>
  );
  const row = asked?.row;

  return (
    <section
      aria-label={FRAPP_LINK_COPY.attachments}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      {count === 0 ? (
        <Group role="group">
          {attach(
            <button
              {...pressAttributes(FRAPP_LINK_COPY.attach)}
              type="button"
              className={cn(
                "fr:flex fr:min-h-row-compact fr:w-full fr:cursor-pointer fr:items-center fr:gap-3 fr:border-0 fr:bg-transparent fr:px-control-inset fr:text-left fr:text-body fr:font-medium fr:text-text fr:transition-colors fr:hover:bg-fill-hover fr:data-[state=open]:bg-fill-hover",
                FOCUS_CLASS,
              )}
            >
              <Symbol
                name="attachment"
                size="regular"
                className="fr:text-text-muted"
              />
              {FRAPP_LINK_COPY.attach}
            </button>,
            "start",
          )}
        </Group>
      ) : (
        <>
          <SectionHeader
            title={FRAPP_LINK_COPY.attachments}
            count={String(count)}
            action={
              canEdit
                ? attach(
                    <LinkButton
                      label={FRAPP_LINK_COPY.attach}
                      disabled={attachments.full}
                    />,
                    "end",
                  )
                : undefined
            }
          />
          {rows.length + uploads.length > 0 ? (
            <Group>
              {rows.map((one) => (
                <AttachedRow key={one.key} row={one} entries={entries(one)} />
              ))}
              {uploads.map((one) => (
                <UploadRow
                  key={one.key}
                  upload={one}
                  onRetry={() => attachments.retryUpload(one.key)}
                  onRemove={() => attachments.removeUpload(one.key)}
                />
              ))}
            </Group>
          ) : null}
        </>
      )}
      <input
        ref={picked}
        type="file"
        accept={acceptAttribute("document")}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) add(file);
        }}
      />
      {asked?.action === "send-in-chat" && row?.link.kind === "document" ? (
        <SendInChatPicker
          card={() =>
            sharedDocumentCard({
              id: row.link.kind === "document" ? row.link.document_id : "",
              name: row.name,
              folder: row.folder,
            })
          }
          onClose={() => setAsked(null)}
        />
      ) : null}
      {asked?.action === "details" && row?.link.kind === "document" ? (
        <FileDetails
          id={row.link.document_id}
          title={row.name}
          onClose={() => setAsked(null)}
        />
      ) : null}
      {asked?.action === "rename" && row ? (
        <RenameLink
          name={row.name}
          onSave={(name) => attachments.rename(row, name)}
          onClose={() => setAsked(null)}
        />
      ) : null}
    </section>
  );
}

function AttachedRow({
  row,
  entries,
}: {
  row: AttachmentRow;
  entries: MenuEntry[];
}) {
  const { link } = row;
  const label = moreLabel(row.name);
  return (
    <Row
      lead={<AttachmentLead kind={link.kind} file={row.file} />}
      title={
        <span className={cn(row.muted ? "fr:text-text-muted" : undefined)}>
          {row.name}
        </span>
      }
      meta={row.detail ?? undefined}
      track={`Attachment: open ${link.kind}`}
      href={
        row.opens && link.kind !== "link" ? frappLinkWebHref(link) : undefined
      }
      // A conversation is checked beside the event. What else is attached
      // opens where its kind does.
      at={link.kind === "message" ? "side" : undefined}
      onOpen={
        row.opens && link.kind === "link"
          ? () => window.open(link.url, "_blank", "noopener,noreferrer")
          : undefined
      }
      menu={entries}
      menuLabel={label}
      trailing={
        row.locked || entries.length > 0 ? (
          <>
            {row.locked && link.kind !== "link" ? (
              <FactSymbol
                symbol="lock"
                word={FRAPP_LINK_COPY.locked(link.kind)}
              />
            ) : null}
            <MoreMenu size="small" label={label} entries={entries} />
          </>
        ) : undefined
      }
    />
  );
}

/** A file on its way up, or one that didn't make it. */
function UploadRow({
  upload,
  onRetry,
  onRemove,
}: {
  upload: AttachmentUpload;
  onRetry: () => void;
  onRemove: () => void;
}) {
  const failed = upload.state === "failed";
  const label = moreLabel(upload.name);
  const entries: MenuEntry[] = [
    {
      label: ATTACHMENT_ACTION_LABELS.remove,
      track: "Attachment: remove upload",
      icon: ACTION_ICONS.remove,
      onSelect: onRemove,
    },
  ];
  return (
    <Row
      lead={<AttachmentLead kind="document" file={upload.file} />}
      title={
        <span className={failed ? undefined : "fr:text-text-muted"}>
          {upload.name}
        </span>
      }
      meta={
        <span role="status" className={failed ? "fr:text-bad" : undefined}>
          {failed
            ? EVENT_ATTACHMENT_WORDS.uploadFailed
            : EVENT_ATTACHMENT_WORDS.uploading}
        </span>
      }
      menu={entries}
      menuLabel={label}
      trailing={
        <>
          {failed ? (
            <LinkButton
              label={EVENT_ATTACHMENT_WORDS.tryAgain}
              onClick={onRetry}
            />
          ) : (
            <Spinner />
          )}
          <MoreMenu size="small" label={label} entries={entries} />
        </>
      }
    />
  );
}

/** A web link's name; a file, minutes and an event keep their own. */
function RenameLink({
  name,
  onSave,
  onClose,
}: {
  name: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState(name);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!typed.trim()) return;
    if (typed.trim() !== name) onSave(typed);
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => (open ? undefined : onClose())}
      title={EVENT_ATTACHMENT_WORDS.renameTitle}
    >
      <form onSubmit={submit} className="fr:flex fr:flex-col fr:gap-4.5">
        <Field label={EVENT_ATTACHMENT_WORDS.name}>
          <TextField
            size="base"
            autoFocus
            value={typed}
            maxLength={FRAPP_LINK_TITLE_MAX}
            onChange={(event) => setTyped(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
        </Field>
        <div className="fr:flex fr:flex-wrap fr:justify-end fr:gap-2">
          <DialogCancel size="small" />
          <Button
            label={EVENT_ATTACHMENT_WORDS.save}
            size="small"
            variant="main"
            type="submit"
            unmet={typed.trim() ? null : EVENT_ATTACHMENT_WORDS.name}
          />
        </div>
      </form>
    </Dialog>
  );
}
