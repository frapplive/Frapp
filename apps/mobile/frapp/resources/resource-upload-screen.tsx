import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  DOCUMENT_TYPES_WORDS,
  NO_DOCUMENT_TYPE,
  RESOURCES_WORDS,
  TOP_FOLDER_VALUE,
  documentTypeChoices,
  documentTypeRows,
  UPLOAD_ROW_STATUS,
  UPLOAD_WORDS,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useDocumentTypes,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourcesData,
  type ResourcesData,
} from "@repo/hooks";
import { titleFromFilename } from "@repo/hooks/document-file-upload";
import { fileKind } from "@repo/hooks/document-library";
import { errorCopy } from "@repo/hooks/error-copy";
import {
  uploadHome,
  useBringUploadsHome,
  useDriveLinkForm,
  useResourceUploadForm,
} from "@repo/hooks/resource-upload-form";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentPhoto,
  type SentUpload,
} from "@/lib/more/document-upload";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { AtInset } from "@repo/ui/phone/edge";
import { IconButton } from "@repo/ui/phone/icon-button";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { Field, TextField } from "@repo/ui/phone/field";
import { Header } from "../ui/header";
import { Picker } from "@repo/ui/phone/picker";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { clearFailure, errorToast, tellAs } from "@repo/ui/phone/toast";
import { DraftRestored, useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import { FileLead } from "./resource-rows";

const tell = tellAs("resource-upload-screen: line");
const tellLink = tellAs("resource-upload-screen: drive link added");

/**
 * Upload on the phone (3C6, #7298): web's `resources/resource-upload.tsx`
 * as a pushed screen, a row per file saying how far it got, the folder
 * preset to where the member stood, the type every file is filed under
 * (#7900), and a Google Drive file by its link.
 * Files come from Files (iCloud, Drive and the rest the system lists) and
 * from Photos, one at a time as the system picker gives them, each through
 * the same gate and the same three calls as today's upload sheet
 * (`lib/more/document-upload.ts`).
 *
 * What was picked is kept as web's is (`useResourceUploadForm`): the swipe
 * back and Back leave it for when Upload is opened for that folder again, and
 * Cancel asks before it lets go of it.
 */
export function ResourceUploadScreen({
  folder: preset,
  onClose,
}: {
  /** By its name, or by its id where its name wasn't here to send. */
  folder: string | null;
  onClose: () => void;
}) {
  const data = useResourcesData();
  useBringUploadsHome(data, clearFailure);
  const folder = data.folderRows?.find(
    ({ id, name }) => id === preset || name === preset,
  );
  // By its id, from then on: its name can change while this is open. A folder
  // just made isn't in the list until it is read again, so that is waited for
  // rather than Upload opening on another.
  const [opened, setOpened] = useState<string | null>();
  const waits = !data.folderRows || (preset && !folder && data.retrying);
  if (opened === undefined && !waits) {
    setOpened(folder?.id ?? uploadHome(data)?.id ?? null);
  }
  if (opened === undefined) {
    return (
      <Screen
        bar={{ onCancel: onClose }}
        header={<Header title={UPLOAD_WORDS.title} />}
      >
        <Skeleton label={RESOURCES_WORDS.loading}>
          <SkeletonRow lead="thing" size="large" />
        </Skeleton>
      </Screen>
    );
  }
  return (
    <UploadForm
      key={opened}
      data={data}
      opened={opened}
      onGone={setOpened}
      onClose={onClose}
    />
  );
}

/**
 * A picked file, and, once its confirm failed, the bytes already in the
 * bucket, so Try again confirms them rather than sending a second copy.
 */
type QueuedPhoto = { image: PickedImage; sent?: SentUpload } | null;

function UploadForm({
  data,
  opened,
  onGone,
  onClose,
}: {
  data: ResourcesData;
  opened: string | null;
  onGone: (home: string | null) => void;
  onClose: () => void;
}) {
  // The chapter's type, picked for every file this run sends (#7900 row 5),
  // as web's.
  const types = documentTypeRows(useDocumentTypes().data);
  const requestUploadUrl = useRequestDocumentUploadUrl();
  const confirmUpload = useConfirmDocumentUpload();
  const form = useResourceUploadForm<QueuedPhoto>({
    data,
    opened,
    onGone,
    onDone: onClose,
    tell,
    errorToast,
    clearFailure,
    send: async (queued, { folderNow, documentType }) => {
      if (!queued) return UPLOAD_WORDS.states.refused;
      let folder: string | null | undefined;
      try {
        folder = await folderNow();
      } catch (error) {
        return errorCopy(error, undefined, { serverWritesForMembers: true });
      }
      if (folder === undefined) return UPLOAD_WORDS.folderGone;
      const result = await uploadDocumentPhoto(
        queued.image,
        {
          title: titleFromFilename(queued.image.filename),
          folder,
          documentType,
        },
        {
          requestUploadUrl: (body) => requestUploadUrl.mutateAsync(body),
          confirm: (body) => confirmUpload.mutateAsync(body),
        },
        // Bytes already up are filed where the form says by now: the folder
        // they were first sent for may have been renamed or deleted since,
        // and filing under its old name would make it again.
        queued.sent && { ...queued.sent, folder, documentType },
      );
      if (result.status === "uploaded") return null;
      return result.sent
        ? {
            reason: result.reason,
            file: { image: queued.image, sent: result.sent },
          }
        : result.reason;
    },
  });
  const { folder, sending, summary } = form;
  const guard = useUnsavedGuard({ changed: form.unsent });

  const pick = async (from: "files" | "photos") => {
    const picked =
      from === "files" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      form.add([
        {
          name: UPLOAD_WORDS.states.refused,
          file: null,
          refusal: picked.reason,
        },
      ]);
      return;
    }
    form.add([{ name: picked.image.filename, file: { image: picked.image } }]);
  };

  // Leaving stops nothing that has gone, so there is nothing to cancel then.
  const begun = sending || summary.filed > 0 || summary.finished;
  return (
    <Screen
      bar={{
        onBack: () => {
          // Nothing left to send: it opens fresh the next time.
          if (!sending && !form.unsent) form.drop();
          onClose();
        },
        onCancel: begun
          ? undefined
          : () =>
              guard.attempt(() => {
                form.drop();
                onClose();
              }),
        main: {
          track: "resource-upload-screen: done",
          label: summary.button,
          unmet: summary.unmet,
          pending: sending,
          onPress: form.submit,
        },
      }}
      header={
        <Header
          title={
            folder
              ? UPLOAD_WORDS.uploadHere(form.into!.label)
              : UPLOAD_WORDS.title
          }
        />
      }
    >
      <View style={styles.form}>
        {form.restored ? (
          <AtInset>
            <DraftRestored onDiscard={form.drop} />
          </AtInset>
        ) : null}
        {form.folderGone ? (
          <AtInset>
            <Text style={styles.line} accessibilityLiveRegion="polite">
              {UPLOAD_WORDS.folderGoneTo(
                folder === null ? null : form.into!.label,
              )}
            </Text>
          </AtInset>
        ) : null}
        <Group>
          <Row
            title={UPLOAD_WORDS.folder}
            trailing={
              <Picker
                size="small"
                label={UPLOAD_WORDS.folder}
                value={folder ?? TOP_FOLDER_VALUE}
                disabled={sending}
                options={form.choices.map((choice) => ({
                  value: choice.id ?? TOP_FOLDER_VALUE,
                  label: choice.label,
                  detail: choice.path ?? undefined,
                }))}
                onChange={(value) =>
                  form.setFolder(value === TOP_FOLDER_VALUE ? null : value)
                }
              />
            }
          />
          {types.length > 0 ? (
            <Row
              title={DOCUMENT_TYPES_WORDS.type}
              trailing={
                <Picker
                  size="small"
                  label={DOCUMENT_TYPES_WORDS.type}
                  value={form.documentType ?? NO_DOCUMENT_TYPE}
                  disabled={sending}
                  options={documentTypeChoices(types)}
                  onChange={(value) =>
                    form.setDocumentType(
                      value === NO_DOCUMENT_TYPE ? null : value,
                    )
                  }
                />
              }
            />
          ) : null}
        </Group>
        <Group>
          {form.rows.map((row) => (
            <Row
              key={row.key}
              lead={
                <FileLead
                  kind={fileKind({
                    content_type: row.file?.image.contentType ?? null,
                  })}
                />
              }
              title={row.name}
              meta={row.reason ?? UPLOAD_WORDS.states[row.state]}
              trailing={
                <View style={styles.trailing}>
                  <StatusSymbol
                    status={UPLOAD_ROW_STATUS[row.state]}
                    word={UPLOAD_WORDS.states[row.state]}
                  />
                  {row.state === "waiting" || row.state === "refused" ? (
                    <IconButton
                      track="resource-upload-screen: remove"
                      size="small"
                      symbol="close"
                      label={UPLOAD_WORDS.remove(row.name)}
                      onPress={() => form.remove(row)}
                    />
                  ) : null}
                </View>
              }
            />
          ))}
        </Group>
        <View style={styles.adds}>
          {canPickFiles() ? (
            <Button
              symbol="plus"
              label={UPLOAD_WORDS.addFiles}
              onPress={() => void pick("files")}
            />
          ) : null}
          <Button
            symbol="photo"
            label={UPLOAD_WORDS.addPhotos}
            onPress={() => void pick("photos")}
          />
          {summary.finished && summary.retryable > 0 ? (
            <Button
              symbol="retry"
              label={UPLOAD_WORDS.tryAgain}
              pending={sending}
              onPress={form.tryAgain}
            />
          ) : null}
        </View>
        <DriveLinkField
          folder={folder}
          link={form.link}
          onLink={form.setLink}
        />
      </View>
      {guard.dialog}
    </Screen>
  );
}

/** A Google Drive file by its link: web's `DriveLinkField`. */
function DriveLinkField({
  folder,
  link,
  onLink,
}: {
  /** By its id; null for the top. */
  folder: string | null;
  link: string;
  onLink: (link: string) => void;
}) {
  const info = useGoogleDriveLinkInfo();
  const form = useDriveLinkForm({
    folder,
    link,
    onLink,
    addLink: useAddGoogleDriveLink(),
    tell: tellLink,
  });
  useFailureToast(form.failure, { track: form.track, retry: form.add });

  if (!info.data?.available) return null;
  const email = info.data.service_account_email;

  return (
    <View style={styles.inset}>
      <Field label={UPLOAD_WORDS.driveLink} error={form.error}>
        <TextField
          value={link}
          placeholder={UPLOAD_WORDS.driveLinkPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={form.type}
          onSubmitEditing={form.add}
          returnKeyType="done"
        />
      </Field>
      <View style={styles.adds}>
        <Button
          label={UPLOAD_WORDS.driveLinkAdd}
          pending={form.adding}
          unmet={link.trim() ? null : UPLOAD_WORDS.driveLinkUnmet}
          onPress={form.add}
        />
      </View>
      {email ? (
        <Text style={styles.line}>{UPLOAD_WORDS.driveLinkShare(email)}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[3] },
  inset: { paddingHorizontal: size.screenInset, gap: space[2] },
  adds: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[1] },
  line: { ...text("meta"), color: color.textMuted },
});
