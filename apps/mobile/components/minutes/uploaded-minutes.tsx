import { useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";
import {
  useConfirmMinutesFile,
  useMinutesFile,
  useRemoveMinutesFile,
  useRequestMinutesFileUploadUrl,
  type MinutesFile,
} from "@repo/hooks";
import { uploadedLine } from "@repo/hooks/document-library";
import { errorCopy } from "@repo/hooks/error-copy";
import { formatDay } from "@repo/formatting";
import { MINUTES_FILE_COPY } from "@repo/validation";
import { eyebrowStyle } from "@/components/eyebrow";
import { ListRow, ListSection } from "@/components/list-section";
import { openItemMenu } from "@/components/item-actions-menu";
import { uploadPickedImageGated, type GateCopy } from "@/lib/chat/gated-upload";
import { trackUpload } from "@/lib/uploads-in-flight";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
} from "@/lib/more/document-upload";
import { shareNamedFile } from "@/lib/more/document-file";
import { confirmAlert } from "@/lib/minutes/meetings-on";
import { MODULE_REFUSAL_COPY } from "@/lib/module-refusal";
import { SUBSCRIPTION_REFUSAL_COPY } from "@/lib/subscription-refusal";
import { useFrappTheme } from "@/lib/theme";

const GATE_COPY: GateCopy = {
  subscription: SUBSCRIPTION_REFUSAL_COPY.minutesFile,
  module: MODULE_REFUSAL_COPY.minutesFile,
};

/**
 * A meeting's uploaded minutes on the phone (#6313; `spec/behavior/meetings.md`
 * § Uploaded minutes), the same row as web's `UploadedMinutes`: the file's
 * name over Documents' uploaded line, which opens it in the share sheet as a
 * Documents file does (`shareDocumentFile`, never as a page). A long press
 * offers Download, Replace file to whoever may edit the minutes, and Remove
 * file to them and the file's uploader. With no file, they get Upload minutes, which opens Files (Photos
 * on a build without the file picker); a reader with no file sees nothing.
 */
export function UploadedMinutes({ meetingId }: { meetingId: string }) {
  const { tokens } = useFrappTheme();
  const state = useMinutesFile(meetingId);
  const requestUpload = useRequestMinutesFileUploadUrl(meetingId);
  const confirmUpload = useConfirmMinutesFile(meetingId);
  const remove = useRemoveMinutesFile(meetingId);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  async function upload() {
    if (busy) return;
    setFailure(null);
    const picked = canPickFiles()
      ? await pickDocumentFile()
      : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      setFailure(picked.reason);
      return;
    }
    setBusy(true);
    try {
      const put = await uploadPickedImageGated(
        picked.image,
        (body) =>
          requestUpload.mutateAsync({
            filename: body.filename,
            content_type: body.content_type,
            size_bytes: body.size_bytes,
          }),
        GATE_COPY,
        MINUTES_FILE_COPY.uploadFailed,
      );
      if (put.status !== "uploaded") {
        if (mounted.current) setFailure(put.reason);
        return;
      }
      // Counted like the upload, so Restart to update waits for it (#7103).
      await trackUpload(() =>
        confirmUpload.mutateAsync({
          filename: picked.image.filename,
          content_type: put.image.contentType,
          size_bytes: put.image.byteSize,
          storage_path: put.image.storagePath,
        }),
      );
    } catch (error) {
      if (mounted.current) {
        setFailure(errorCopy(error, MINUTES_FILE_COPY.uploadFailed));
      }
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  async function open(file: MinutesFile) {
    setFailure(null);
    const shared = await shareNamedFile(
      {
        key: `minutes-${meetingId}`,
        url: file.download_url,
        fileName: file.file_name,
        contentType: file.content_type,
      },
      () => mounted.current,
    );
    if (!shared && mounted.current) setFailure(MINUTES_FILE_COPY.openFailed);
  }

  async function removeFile() {
    const ok = await confirmAlert({
      title: MINUTES_FILE_COPY.removeTitle,
      body: MINUTES_FILE_COPY.removeBody,
      confirmLabel: MINUTES_FILE_COPY.remove,
      destructive: true,
    });
    if (!ok) return;
    setFailure(null);
    try {
      await remove.mutateAsync();
    } catch (error) {
      if (mounted.current) {
        setFailure(errorCopy(error, MINUTES_FILE_COPY.removeFailed));
      }
    }
  }

  const data = state.data;
  if (!data) return null;
  const { file, can_manage: canManage, can_remove: canRemove } = data;
  if (!file && !canManage) return null;

  if (!file) {
    return (
      <ListSection>
        <ListRow
          label={busy ? MINUTES_FILE_COPY.uploading : MINUTES_FILE_COPY.upload}
          action
          disabled={busy}
          description={failure}
          descriptionTone="destructive"
          onPress={() => void upload()}
        />
      </ListSection>
    );
  }

  const openMenu = () =>
    openItemMenu({
      title: file.file_name,
      actions: [
        {
          key: "download",
          label: MINUTES_FILE_COPY.download,
          run: () => void open(file),
        },
        ...(canManage
          ? [
              {
                key: "replace",
                label: MINUTES_FILE_COPY.replace,
                run: () => void upload(),
              },
            ]
          : []),
        // Its uploader may remove it without editing the minutes (#6313).
        ...(canRemove
          ? [
              {
                key: "remove",
                label: MINUTES_FILE_COPY.remove,
                destructive: true,
                run: () => void removeFile(),
              },
            ]
          : []),
      ],
    });

  return (
    <View style={{ gap: tokens.spacing.sm }}>
      <Text
        accessibilityRole="header"
        style={[eyebrowStyle(tokens), { color: tokens.color.text.muted }]}
      >
        {MINUTES_FILE_COPY.label}
      </Text>
      <ListSection>
        <ListRow
          label={busy ? MINUTES_FILE_COPY.uploading : file.file_name}
          description={
            failure ??
            uploadedLine(formatDay(file.uploaded_at), file.uploaded_by_name)
          }
          descriptionTone={failure ? "destructive" : "default"}
          disabled={busy}
          onPress={() => void open(file)}
          onLongPress={openMenu}
          accessibilityHint="Opens the file to save or share it."
        />
      </ListSection>
    </View>
  );
}
