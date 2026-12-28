import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { fileKind } from "@repo/hooks/document-library";
import { EVENT_ATTACHMENT_WORDS } from "@repo/hooks/event-attachment-words";
import {
  useAttachPicker,
  type EventAttachments,
} from "@repo/hooks/event-attachments";
import {
  FRAPP_LINK_COPY,
  FRAPP_LINK_TITLE_MAX,
  frappLinkKey,
} from "@repo/validation";
import { webAppOrigin } from "@/lib/onboarding/chapter-wizard/invite-link";
import { canPickFiles } from "@/lib/more/document-upload";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Field, TextField } from "@repo/ui/phone/field";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet, SheetSearch } from "@repo/ui/phone/sheet";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Symbol } from "@repo/ui/phone/symbol";
import { AttachmentLead } from "./attachment-lead";
import type { EventFile } from "./send-event-file";

type AttachSheetProps = {
  attachments: EventAttachments<EventFile>;
  eventId: string;
  /** Opens the phone's own picker, once the sheet is away. */
  onPick: (from: "files" | "photos") => void;
  onClose: () => void;
};

/**
 * Attach on the phone (#7974), web's `attach-panel.tsx` as a sheet: one
 * field that searches the chapter's files, minutes and events and takes a
 * pasted address, a file or a photo from this phone, and what is recent. A
 * tap attaches it and closes; an address outside Frapp asks for a name.
 */
export function AttachSheet({
  open,
  ...props
}: AttachSheetProps & { open: boolean }) {
  return (
    <Sheet
      open={open}
      onClose={props.onClose}
      title={FRAPP_LINK_COPY.attach}
      track="Attach to event"
      // The field stays put as what is under it changes.
      height="tall"
    >
      {/* Inside, so each opening starts afresh. */}
      <AttachBody {...props} />
    </Sheet>
  );
}

function AttachBody({
  attachments,
  eventId,
  onPick,
  onClose,
}: AttachSheetProps) {
  const [typed, setTyped] = useState("");
  const picker = useAttachPicker(typed, {
    open: true,
    eventId,
    links: attachments.links,
    origins: [webAppOrigin()],
  });
  const pick = (from: "files" | "photos") => {
    onClose();
    onPick(from);
  };

  return (
    <View style={styles.body}>
      <SheetSearch
        value={typed}
        onChange={setTyped}
        placeholder={FRAPP_LINK_COPY.pickerPlaceholder}
      />
      {typed.trim() || !attachments.takesFiles ? null : (
        <Group look="bare">
          {canPickFiles() ? (
            <Row
              size="compact"
              track="Attach: upload a file"
              lead={<Symbol name="upload" tint={color.textMuted} />}
              title={EVENT_ATTACHMENT_WORDS.uploadFile}
              onOpen={() => pick("files")}
            />
          ) : null}
          <Row
            size="compact"
            track="Attach: photo"
            lead={<Symbol name="photo" tint={color.textMuted} />}
            title={EVENT_ATTACHMENT_WORDS.photo}
            onOpen={() => pick("photos")}
          />
        </Group>
      )}
      {picker.kind === "web" ? (
        <WebLink
          key={picker.url}
          host={picker.host}
          unmet={picker.unmet}
          onAttach={(name) => {
            attachments.attachWeb(picker.url, name);
            onClose();
          }}
        />
      ) : picker.kind === "problem" ? (
        <EmptyLine line={picker.line} />
      ) : (
        <>
          {picker.heading ? (
            <View style={styles.recent}>
              <Text accessibilityRole="header" style={styles.heading}>
                {picker.heading}
              </Text>
            </View>
          ) : null}
          {picker.options.length > 0 ? (
            <Group look="bare">
              {picker.options.map(({ record, detail }) => (
                <Row
                  key={frappLinkKey(record.target)}
                  size="base"
                  track={`Attach: ${record.kind}`}
                  lead={
                    <AttachmentLead
                      kind={record.kind}
                      file={
                        record.kind === "document"
                          ? fileKind({
                              content_type: record.contentType ?? null,
                            })
                          : null
                      }
                    />
                  }
                  title={
                    record.kind === "message" ? `#${record.name}` : record.name
                  }
                  meta={detail}
                  onOpen={() => {
                    attachments.attachRecord(record);
                    onClose();
                  }}
                />
              ))}
            </Group>
          ) : null}
          {picker.line ? <EmptyLine line={picker.line} /> : null}
        </>
      )}
    </View>
  );
}

/** An address outside Frapp: where it goes, a name for it, and Attach. */
function WebLink({
  host,
  unmet,
  onAttach,
}: {
  host: string;
  unmet: string | null;
  onAttach: (name: string) => void;
}) {
  const [name, setName] = useState("");
  const attach = () => {
    if (!unmet) onAttach(name);
  };
  return (
    <View style={styles.web}>
      <Group look="bare">
        <Row
          size="base"
          lead={<AttachmentLead kind="link" file={null} />}
          title={host}
          meta={EVENT_ATTACHMENT_WORDS.webLink}
        />
      </Group>
      <Field label={EVENT_ATTACHMENT_WORDS.name}>
        <TextField
          value={name}
          placeholder={host}
          maxLength={FRAPP_LINK_TITLE_MAX}
          onChangeText={setName}
          onSubmitEditing={attach}
          returnKeyType="done"
        />
      </Field>
      <View style={styles.commit}>
        <Button
          variant="main"
          label={FRAPP_LINK_COPY.attach}
          track="Attach: web link"
          unmet={unmet}
          onPress={attach}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[2], paddingBottom: space[4] },
  recent: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.lineStrong,
    paddingTop: space[3],
  },
  heading: { ...text("meta"), color: color.textMuted },
  web: { gap: space[3] },
  commit: { alignItems: "flex-end" },
});
