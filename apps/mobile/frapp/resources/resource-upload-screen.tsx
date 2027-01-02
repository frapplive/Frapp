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
  folderChoice,
  placeNamer,
  uploadFolderChoices,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useDocumentTypes,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourceUploadQueue,
  useResourcesData,
} from "@repo/hooks";
import { titleFromFilename } from "@repo/hooks/document-file-upload";
import { fileKind } from "@repo/hooks/document-library";
import { errorCopy } from "@repo/hooks/error-copy";
import { useFieldFailure } from "@repo/hooks/use-failure-line";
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
import { clearFailure, errorToast, toast } from "@repo/ui/phone/toast";
import { FileLead } from "./resource-rows";

/**
 * Files that didn't go up. Taken down as they are sent again, and as the
 * folder or the type changes: its Try again sends them as they were set when
 * they failed, and the form's own as they are set.
 */
const NOT_UPLOADED = "resource-upload-screen: not uploaded";

/**
 * Upload on the phone (3C6, #7298): web's `resources/resource-upload.tsx`
 * as a pushed screen, a row per file saying how far it got, the folder
 * preset to where the member stood, the type every file is filed under
 * (#7900), and a Google Drive file by its link.
 * Files come from Files (iCloud, Drive and the rest the system lists) and
 * from Photos, one at a time as the system picker gives them, each through
 * the same gate and the same three calls as today's upload sheet
 * (`lib/more/document-upload.ts`).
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
  if (!data.folderRows) {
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
  const named = data.index ? placeNamer(data.index) : undefined;
  return (
    <UploadForm
      choices={uploadFolderChoices(
        data.folderRows,
        data.viewer,
        RESOURCES_WORDS.top,
        named,
      )}
      named={named}
      preset={data.folderRows.find(({ id }) => id === preset)?.name ?? preset}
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
  choices,
  named,
  preset,
  onClose,
}: {
  choices: ReturnType<typeof uploadFolderChoices>;
  named: ReturnType<typeof placeNamer> | undefined;
  preset: string | null;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState<string | null>(() =>
    choices.some((choice) => choice.name === preset)
      ? preset
      : (choices[0]?.name ?? null),
  );
  // The chapter's type, picked for every file this run sends (#7900 row 5),
  // as web's.
  const types = documentTypeRows(useDocumentTypes().data);
  const [documentType, setDocumentType] = useState<string | null>(null);
  const requestUploadUrl = useRequestDocumentUploadUrl();
  const confirmUpload = useConfirmDocumentUpload();
  const queue = useResourceUploadQueue<QueuedPhoto>(async (queued, into) => {
    if (!queued) return UPLOAD_WORDS.states.refused;
    const result = await uploadDocumentPhoto(
      queued.image,
      {
        title: titleFromFilename(queued.image.filename),
        folder: into,
        documentType,
      },
      {
        requestUploadUrl: (body) => requestUploadUrl.mutateAsync(body),
        confirm: (body) => confirmUpload.mutateAsync(body),
      },
      queued.sent,
    );
    if (result.status === "uploaded") return null;
    return result.sent
      ? {
          reason: result.reason,
          file: { image: queued.image, sent: result.sent },
        }
      : result.reason;
  });
  const where = folderChoice(folder, RESOURCES_WORDS.top, named);
  const send = async (retry = false) => {
    clearFailure(NOT_UPLOADED);
    const run = await queue.start(folder, { retry });
    if (run?.failed) {
      errorToast({
        line: run.line,
        track: NOT_UPLOADED,
        retry: () => void send(true),
      });
    } else if (run) {
      toast({ line: run.line, track: "resource-upload-screen: line" });
    }
  };

  const pick = async (from: "files" | "photos") => {
    const picked =
      from === "files" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      queue.add([
        {
          name: UPLOAD_WORDS.states.refused,
          file: null,
          refusal: picked.reason,
        },
      ]);
      return;
    }
    queue.add([{ name: picked.image.filename, file: { image: picked.image } }]);
  };

  // Leaving stops nothing that has gone, so there is nothing to cancel then.
  const begun =
    queue.sending || queue.summary.filed > 0 || queue.summary.finished;
  return (
    <Screen
      bar={{
        onBack: onClose,
        onCancel: begun ? undefined : onClose,
        main: {
          track: "resource-upload-screen: done",
          label: queue.summary.button,
          unmet: queue.summary.unmet,
          pending: queue.sending,
          onPress: () => {
            if (queue.summary.finished) onClose();
            else void send();
          },
        },
      }}
      header={
        <Header
          title={
            folder ? UPLOAD_WORDS.uploadHere(where.label) : UPLOAD_WORDS.title
          }
        />
      }
    >
      <View style={styles.form}>
        <Group>
          <Row
            title={UPLOAD_WORDS.folder}
            trailing={
              <Picker
                size="small"
                label={UPLOAD_WORDS.folder}
                value={folder ?? TOP_FOLDER_VALUE}
                disabled={queue.sending}
                options={choices.map((choice) => ({
                  value: choice.name ?? TOP_FOLDER_VALUE,
                  label: choice.label,
                  detail: choice.path ?? undefined,
                }))}
                onChange={(value) => {
                  clearFailure(NOT_UPLOADED);
                  setFolder(value === TOP_FOLDER_VALUE ? null : value);
                }}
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
                  value={documentType ?? NO_DOCUMENT_TYPE}
                  disabled={queue.sending}
                  options={documentTypeChoices(types)}
                  onChange={(value) => {
                    clearFailure(NOT_UPLOADED);
                    setDocumentType(value === NO_DOCUMENT_TYPE ? null : value);
                  }}
                />
              }
            />
          ) : null}
        </Group>
        <Group>
          {queue.rows.map((row) => (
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
                      onPress={() => queue.remove(row.key)}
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
          {queue.summary.finished && queue.summary.retryable > 0 ? (
            <Button
              symbol="retry"
              label={UPLOAD_WORDS.tryAgain}
              pending={queue.sending}
              onPress={() => void send(true)}
            />
          ) : null}
        </View>
        <DriveLinkField folder={folder} />
      </View>
    </Screen>
  );
}

/** A Google Drive file by its link: web's `DriveLinkField`. */
function DriveLinkField({ folder }: { folder: string | null }) {
  const info = useGoogleDriveLinkInfo();
  const addLink = useAddGoogleDriveLink();
  const [link, setLink] = useState("");
  const { error, failure, say, clear } = useFieldFailure();
  const trimmed = link.trim();

  const add = () => {
    if (!trimmed || addLink.isPending) return;
    clear();
    addLink.mutate(
      { link: trimmed, folder },
      {
        onSuccess: (doc) => {
          setLink("");
          toast({
            line: UPLOAD_WORDS.driveLinkAdded(doc.title),
            track: "resource-upload-screen: drive link added",
          });
        },
        onError: (caught) =>
          say(
            caught,
            errorCopy(caught, UPLOAD_WORDS.cantAddLink, {
              serverWritesForMembers: true,
            }),
            UPLOAD_WORDS.cantAddLink,
          ),
      },
    );
  };
  useFailureToast(failure, {
    track: "resource-upload-screen: drive link not added",
    retry: add,
  });

  if (!info.data?.available) return null;
  const email = info.data.service_account_email;

  return (
    <View style={styles.inset}>
      <Field label={UPLOAD_WORDS.driveLink} error={error}>
        <TextField
          value={link}
          placeholder={UPLOAD_WORDS.driveLinkPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(next) => {
            setLink(next);
            clear();
          }}
          onSubmitEditing={add}
          returnKeyType="done"
        />
      </Field>
      <View style={styles.adds}>
        <Button
          label={UPLOAD_WORDS.driveLinkAdd}
          pending={addLink.isPending}
          unmet={trimmed ? null : UPLOAD_WORDS.driveLinkPlaceholder}
          onPress={add}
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
