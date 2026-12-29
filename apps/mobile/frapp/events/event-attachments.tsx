import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { View } from "react-native";
import {
  PHONE_DOWNLOAD_LABEL,
  RESOURCES_WORDS,
  useDocumentDownloadUrl,
} from "@repo/hooks";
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
  CONTROL_WORDS,
  FRAPP_LINK_COPY,
  FRAPP_LINK_TITLE_MAX,
  MAX_UPLOAD_LABEL,
  TOAST_UNDO_WORD,
  frappLinkWebHref,
  type FrappLink,
} from "@repo/validation";
import { asRoute } from "@/lib/href";
import {
  pickDocumentFile,
  pickDocumentPhoto,
} from "@/lib/more/document-upload";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { SendInChatPicker } from "../chat/send-in-chat-picker";
import { copyAddress, copyPageLink } from "../resources/file-links";
import { minutesArrivalRoute } from "../resources/open-file";
import { FileDetails } from "../resources/resource-details";
import { useShareOneSheet } from "../resources/share-one-sheet";
import { channelPath, eventPath, resourceFilePath } from "../shell/places";
import { color } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { FactSymbol } from "@repo/ui/phone/word-mark";
import { Field, TextField } from "@repo/ui/phone/field";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Spinner } from "@repo/ui/phone/spinner";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { AttachSheet } from "./attach-sheet";
import { AttachmentLead } from "./attachment-lead";
import { useSendEventFile, type EventFile } from "./send-event-file";

type Ready = Extract<EventPage, { status: "ready" }>;

const ACTION_SYMBOLS: Record<AttachmentAction, SymbolName> = {
  download: "share",
  "send-in-chat": "message",
  "copy-link": "link",
  details: "details",
  rename: "edit",
  remove: "close",
};

const OPEN_FAILED = "Couldn't open that link.";

const SAY = {
  failed: (line: string, track: string, again?: () => void) => {
    errorToast({ line, track, retry: again });
  },
  undo: (line: string, track: string, onUndo: () => void) => {
    toast({
      line,
      track,
      action: { label: TOAST_UNDO_WORD, onAction: onUndo },
    });
  },
};

/** Where a record opens on the phone. */
function recordPath(link: Exclude<FrappLink, { kind: "link" }>): string {
  switch (link.kind) {
    case "document":
      return resourceFilePath(link.document_id, "event");
    case "event":
      return eventPath(link.event_id);
    case "message":
      return channelPath(link.channel_id, link.message_id);
    case "minutes":
      // Only the minutes' id is stored: their route places them.
      return minutesArrivalRoute(link.meeting_id);
  }
}

/**
 * What is attached to an event (#7924, #7974), web's `EventAttachments`: a
 * row each, its kind's symbol, its live name and what it is. A web link
 * opens in the in-app browser, a record its screen; one the reader can't
 * open is a lock with nothing to press. A row's "..." holds what can be done
 * with it. Whoever may edit the event has Attach on the heading, or a row of
 * its own while nothing is attached.
 */
export function EventAttachments({
  page,
  agenda,
}: {
  page: Ready;
  agenda: EventAgenda;
}) {
  const router = useRouter();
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
  const fetchUrl = useDocumentDownloadUrl();
  const share = useShareOneSheet(RESOURCES_WORDS.cantDownload, "event");
  const { rows, uploads, canEdit, count } = attachments;
  if (!attachments.shown) return null;

  const act = (action: AttachmentAction, row: AttachmentRow) => {
    const { link } = row;
    switch (action) {
      case "download":
        if (link.kind === "document") {
          share(link.document_id, () => fetchUrl.mutateAsync(link.document_id));
        }
        return;
      case "copy-link":
        if (link.kind === "link") copyAddress(link.url);
        else copyPageLink(frappLinkWebHref(link));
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
      label: action === "download" ? PHONE_DOWNLOAD_LABEL : label,
      track: `Attachment: ${action}`,
      icon: ACTION_SYMBOLS[action],
      onSelect: () => act(action, row),
    }));
  const openRow = ({ link }: AttachmentRow) => {
    if (link.kind !== "link") {
      router.push(asRoute(recordPath(link)));
      return;
    }
    void WebBrowser.openBrowserAsync(link.url).catch(() =>
      errorToast({ line: OPEN_FAILED }),
    );
  };

  const pick = async (from: "files" | "photos") => {
    const picked =
      from === "files" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      const { file } = picked;
      errorToast({
        line: !file
          ? picked.reason
          : file.problem === "size"
            ? EVENT_ATTACHMENT_WORDS.tooLarge(file.name, MAX_UPLOAD_LABEL)
            : EVENT_ATTACHMENT_WORDS.wrongType(file.name),
        track: `event-attachments: refused, ${file?.problem ?? "pick"}`,
      });
      return;
    }
    const { image } = picked;
    attachments.upload(
      { image },
      titleFromFilename(image.filename),
      image.contentType,
    );
  };
  const row = asked?.row;
  const file = row?.link.kind === "document" ? row.link.document_id : null;

  return (
    <View accessibilityLabel={FRAPP_LINK_COPY.attachments}>
      {count === 0 ? (
        <Group>
          <Row
            size="base"
            track="Attach"
            lead={<Symbol name="attachment" tint={color.textMuted} />}
            title={FRAPP_LINK_COPY.attach}
            onOpen={() => setOpen(true)}
          />
        </Group>
      ) : (
        <>
          <SectionHeader
            title={FRAPP_LINK_COPY.attachments}
            count={String(count)}
            action={
              canEdit ? (
                <LinkButton
                  label={FRAPP_LINK_COPY.attach}
                  disabled={attachments.full}
                  onPress={() => setOpen(true)}
                />
              ) : undefined
            }
          />
          {rows.length + uploads.length > 0 ? (
            <Group>
              {rows.map((one) => (
                <Row
                  key={one.key}
                  size="base"
                  track={`Attachment: open ${one.link.kind}`}
                  emphasis={one.muted ? "read" : "normal"}
                  lead={<AttachmentLead kind={one.link.kind} file={one.file} />}
                  title={one.name}
                  meta={one.detail ?? undefined}
                  onOpen={one.opens ? () => openRow(one) : undefined}
                  trailing={
                    one.locked && one.link.kind !== "link" ? (
                      <FactSymbol
                        symbol="lock"
                        word={FRAPP_LINK_COPY.locked(one.link.kind)}
                      />
                    ) : undefined
                  }
                  menu={entries(one)}
                  more
                />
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
      <AttachSheet
        open={open}
        attachments={attachments}
        eventId={page.event.id}
        onPick={(from) => void pick(from)}
        onClose={() => setOpen(false)}
      />
      {asked?.action === "send-in-chat" && row && file ? (
        <SendInChatPicker
          card={() =>
            sharedDocumentCard({ id: file, name: row.name, folder: row.folder })
          }
          onClose={() => setAsked(null)}
        />
      ) : null}
      {asked?.action === "details" && row && file ? (
        <FileDetails
          id={file}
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
    </View>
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
  return (
    <Row
      size="base"
      emphasis={failed ? "normal" : "read"}
      lead={<AttachmentLead kind="document" file={upload.file} />}
      title={upload.name}
      meta={
        failed
          ? EVENT_ATTACHMENT_WORDS.uploadFailed
          : EVENT_ATTACHMENT_WORDS.uploading
      }
      metaTone={failed ? "bad" : "muted"}
      trailing={
        failed ? (
          <LinkButton
            label={EVENT_ATTACHMENT_WORDS.tryAgain}
            track="Attachment: try again"
            onPress={onRetry}
          />
        ) : (
          <Spinner />
        )
      }
      menu={[
        {
          label: ATTACHMENT_ACTION_LABELS.remove,
          track: "Attachment: remove upload",
          icon: ACTION_SYMBOLS.remove,
          onSelect: onRemove,
        },
      ]}
      more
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
  const save = () => {
    if (!typed.trim()) return;
    if (typed.trim() !== name) onSave(typed);
    onClose();
  };
  return (
    <Dialog
      open
      title={EVENT_ATTACHMENT_WORDS.renameTitle}
      onClose={onClose}
      actions={
        <>
          <Button
            variant="quiet"
            label={CONTROL_WORDS.cancel}
            onPress={onClose}
          />
          <Button
            variant="main"
            label={EVENT_ATTACHMENT_WORDS.save}
            unmet={typed.trim() ? null : EVENT_ATTACHMENT_WORDS.name}
            onPress={save}
          />
        </>
      }
    >
      <Field label={EVENT_ATTACHMENT_WORDS.name}>
        <TextField
          autoFocus
          selectTextOnFocus
          value={typed}
          maxLength={FRAPP_LINK_TITLE_MAX}
          onChangeText={setTyped}
          onSubmitEditing={save}
          returnKeyType="done"
        />
      </Field>
    </Dialog>
  );
}
