import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  RESOURCES_WORDS,
  UPLOAD_WORDS,
  folderChoice,
  uploadFolderChoices,
  useAddGoogleDriveLink,
  useConfirmDocumentUpload,
  useGoogleDriveLinkInfo,
  useRequestDocumentUploadUrl,
  useResourceUploadQueue,
  useResourcesData,
  type UploadRowState,
} from "@repo/hooks";
import { errorCopy } from "@repo/hooks/error-copy";
import type { StatusSymbolName } from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
  uploadDocumentPhoto,
} from "@/lib/more/document-upload";
import { color, size, space, text } from "../theme";
import { Button, IconButton } from "../ui/button";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Picker } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { toast } from "../ui/toast";
import { FileLead } from "./resource-rows";

const UPLOAD_STATUS: Record<UploadRowState, StatusSymbolName> = {
  waiting: "waiting",
  sending: "waiting",
  filed: "done",
  refused: "absent",
};

/** The top of Documents, as the picker keys it. */
const TOP = "\u0000top";

/**
 * Upload on the phone (3C6, #7298): web's `resources/resource-upload.tsx`
 * as a pushed screen, a row per file saying how far it got, the folder
 * preset to where the member stood, and a Google Drive file by its link.
 * Files come from Files (iCloud, Drive and the rest the system lists) and
 * from Photos, one at a time as the system picker gives them, each through
 * the same gate and the same three calls as today's upload sheet
 * (`lib/more/document-upload.ts`).
 */
export function ResourceUploadScreen({
  folder: preset,
  onClose,
}: {
  folder: string | null;
  onClose: () => void;
}) {
  const data = useResourcesData();
  if (!data.folderRows) {
    return (
      <Screen header={<Header lead="close" title={UPLOAD_WORDS.title} onLead={onClose} />}>
        <Skeleton label={RESOURCES_WORDS.loading}>
          <SkeletonRow lead="thing" size="large" />
        </Skeleton>
      </Screen>
    );
  }
  return (
    <UploadForm
      choices={uploadFolderChoices(data.folderRows, data.viewer, RESOURCES_WORDS.top)}
      preset={preset}
      onClose={onClose}
    />
  );
}

function UploadForm({
  choices,
  preset,
  onClose,
}: {
  choices: ReturnType<typeof uploadFolderChoices>;
  preset: string | null;
  onClose: () => void;
}) {
  const [folder, setFolder] = useState<string | null>(() =>
    choices.some((choice) => choice.name === preset)
      ? preset
      : (choices[0]?.name ?? null),
  );
  const requestUploadUrl = useRequestDocumentUploadUrl();
  const confirmUpload = useConfirmDocumentUpload();
  const queue = useResourceUploadQueue<PickedImage | null>(async (image, into) => {
    if (!image) return UPLOAD_WORDS.states.refused;
    const result = await uploadDocumentPhoto(
      image,
      { title: "", folder: into },
      {
        requestUploadUrl: (body) => requestUploadUrl.mutateAsync(body),
        confirm: (body) => confirmUpload.mutateAsync(body),
      },
    );
    return result.status === "uploaded" ? null : result.reason;
  });
  const where = folderChoice(folder, RESOURCES_WORDS.top);

  const pick = async (from: "files" | "photos") => {
    const picked = from === "files" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "cancelled") return;
    if (picked.status === "refused") {
      queue.add([{ name: UPLOAD_WORDS.states.refused, file: null, refusal: picked.reason }]);
      return;
    }
    queue.add([{ name: picked.image.filename, file: picked.image }]);
  };

  const [said, setSaid] = useState<string | null>(null);
  if (queue.summary.line && queue.summary.line !== said && !queue.sending) {
    setSaid(queue.summary.line);
    toast({ line: queue.summary.line });
  }

  return (
    <Screen
      header={
        <Header
          lead="close"
          title={folder ? UPLOAD_WORDS.uploadHere(where.label) : UPLOAD_WORDS.title}
          onLead={onClose}
          action={
            <Button
              variant="main"
              size="base"
              label={
                queue.summary.finished
                  ? UPLOAD_WORDS.done
                  : UPLOAD_WORDS.send(Math.max(queue.summary.waiting, 1))
              }
              unmet={
                queue.summary.waiting === 0 && !queue.summary.finished
                  ? UPLOAD_WORDS.noFiles
                  : null
              }
              pending={queue.sending}
              onPress={() => {
                if (queue.summary.finished) onClose();
                else void queue.start(folder);
              }}
            />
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
                label={UPLOAD_WORDS.folder}
                value={folder ?? TOP}
                disabled={queue.sending}
                options={choices.map((choice) => ({
                  value: choice.name ?? TOP,
                  label: choice.label,
                  detail: choice.path ?? undefined,
                }))}
                onChange={(value) => setFolder(value === TOP ? null : value)}
              />
            }
          />
        </Group>
        <Group>
          {queue.rows.map((row) => (
            <Row
              key={row.key}
              lead={<FileLead doc={{ content_type: row.file?.contentType ?? null }} />}
              title={row.name}
              meta={row.reason ?? UPLOAD_WORDS.states[row.state]}
              trailing={
                <View style={styles.trailing}>
                  <StatusSymbol
                    status={UPLOAD_STATUS[row.state]}
                    word={UPLOAD_WORDS.states[row.state]}
                  />
                  {row.state === "waiting" || row.state === "refused" ? (
                    <IconButton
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
              size="base"
              symbol="plus"
              label={UPLOAD_WORDS.addFiles}
              onPress={() => void pick("files")}
            />
          ) : null}
          <Button
            size="base"
            symbol="photo"
            label={UPLOAD_WORDS.addPhotos}
            onPress={() => void pick("photos")}
          />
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
  const [error, setError] = useState<string | null>(null);
  if (!info.data?.available) return null;
  const email = info.data.service_account_email;
  const trimmed = link.trim();

  const add = () => {
    if (!trimmed) return;
    addLink.mutate(
      { link: trimmed, folder },
      {
        onSuccess: (doc) => {
          setLink("");
          setError(null);
          toast({ line: UPLOAD_WORDS.driveLinkAdded(doc.title) });
        },
        onError: (failure) => setError(errorCopy(failure, undefined, { serverWritesForMembers: true })),
      },
    );
  };

  return (
    <View style={styles.inset}>
      <Field label={UPLOAD_WORDS.driveLink} error={error}>
        <TextField
          size="base"
          value={link}
          placeholder={UPLOAD_WORDS.driveLinkPlaceholder}
          autoCapitalize="none"
          autoCorrect={false}
          onChangeText={(next) => {
            setLink(next);
            setError(null);
          }}
          onSubmitEditing={add}
          returnKeyType="done"
        />
      </Field>
      <View style={styles.adds}>
        <Button
          size="base"
          label={UPLOAD_WORDS.driveLinkAdd}
          pending={addLink.isPending}
          unmet={trimmed ? null : UPLOAD_WORDS.driveLinkPlaceholder}
          onPress={add}
        />
      </View>
      {email ? <Text style={styles.line}>{UPLOAD_WORDS.driveLinkShare(email)}</Text> : null}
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
