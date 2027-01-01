import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { formatBytes } from "@repo/formatting";
import {
  BACKWORK_COPY_LABELS,
  BACKWORK_UPLOAD_WORDS as WORDS,
  EMPTY_BACKWORK_FIELDS,
  backworkFileUnmet,
  backworkViewer,
  backworkYears,
  useConfirmBackworkUpload,
  useRequestBackworkUploadUrl,
  type BackworkCourseFields,
  type BackworkFields,
} from "@repo/hooks";
import { titleFromFilename } from "@repo/hooks/document-file-upload";
import { fileKind } from "@repo/hooks/document-library";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { Field, TextField } from "@repo/ui/phone/field";
import { TypeRow } from "@repo/ui/phone/form-row";
import { Group } from "@repo/ui/phone/group";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Picker } from "@repo/ui/phone/picker";
import { Row } from "@repo/ui/phone/row";
import { Choice } from "@repo/ui/phone/segments";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { useUnsavedGuard } from "@repo/ui/phone/unsaved-guard";
import {
  ASSIGNMENT_TYPES,
  DOCUMENT_VARIANTS,
  SEMESTERS,
  guardIntDraft,
} from "@repo/validation";
import type { PickedImage } from "@/lib/chat/attachment-upload";
import { uploadBackworkFile } from "@/lib/more/backwork-upload";
import {
  canPickFiles,
  pickDocumentFile,
  pickDocumentPhoto,
} from "@/lib/more/document-upload";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useShellAccess } from "../shell/use-shell-access";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { FileLead } from "./resource-rows";

/** A cleared pick: a list's value can't be blank. */
const NONE = "\u0000none";

/** The copies as the concept orders them: the two the phone takes come first. */
const COPIES = [...DOCUMENT_VARIANTS]
  .sort((a, b) => Number(a === "Student Copy") - Number(b === "Student Copy"))
  .map((value) => ({ value, label: BACKWORK_COPY_LABELS[value] }));

/**
 * Upload backwork on the phone: one file and its details, filed for the
 * chapter as it is. Web's page does many at once, covers names and keeps
 * drafts; a Student copy needs its names covered, so it is pointed there.
 */
export function BackworkUploadScreen({
  course,
  onClose,
}: {
  /** The class it was opened from, filled in. */
  course: BackworkCourseFields | null;
  onClose: () => void;
}) {
  const { access } = useShellAccess();
  const { hold } = usePaidWriteHold();
  const requestUploadUrl = useRequestBackworkUploadUrl();
  const confirmUpload = useConfirmBackworkUpload();
  const [file, setFile] = useState<PickedImage | null>(null);
  const [start] = useState<BackworkFields>(() => ({
    ...EMPTY_BACKWORK_FIELDS,
    ...course,
  }));
  const [fields, setFields] = useState(start);
  const [sending, setSending] = useState(false);
  const shown = useRef(true);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
    };
  }, []);
  const changed =
    file !== null || JSON.stringify(fields) !== JSON.stringify(start);
  const guard = useUnsavedGuard({ changed: changed && !sending });

  if (access.permissions && !backworkViewer(access.permissions).uploads) {
    return (
      <Screen header={<Header title={WORDS.title} />}>
        <EmptyLine line={WORDS.noRole} />
      </Screen>
    );
  }

  const set = (change: Partial<BackworkFields>) =>
    setFields((held) => ({ ...held, ...change }));

  const pick = async (from: "file" | "photo") => {
    const picked =
      from === "file" ? await pickDocumentFile() : await pickDocumentPhoto();
    if (picked.status === "refused") {
      errorToast({ line: picked.reason, track: "backwork-upload: file" });
    }
    if (picked.status !== "picked") return;
    setFile(picked.image);
    // The file's own name, until someone writes a better one.
    setFields((held) => ({
      ...held,
      title: held.title.trim() || titleFromFilename(picked.image.filename),
    }));
  };

  const send = async () => {
    if (!file || sending) return;
    setSending(true);
    const result = await uploadBackworkFile(file, fields, {
      requestUploadUrl: (body) => requestUploadUrl.mutateAsync(body),
      confirm: (body) => confirmUpload.mutateAsync(body),
    });
    if (result.status === "uploaded") {
      toast({
        line: WORDS.uploaded(result.title),
        track: "backwork-upload: uploaded",
      });
      if (shown.current) onClose();
      return;
    }
    errorToast({ line: result.reason, track: "backwork-upload: failed" });
    setSending(false);
  };

  const typed = (key: keyof BackworkFields, label: string) => (
    <Field label={label}>
      <TextField
        value={fields[key]}
        onChangeText={(value) => set({ [key]: value })}
        disabled={sending}
        returnKeyType="done"
      />
    </Field>
  );
  const picked = (
    key: keyof BackworkFields,
    label: string,
    values: readonly string[],
  ) => (
    <Row
      title={label}
      trailing={
        <Picker
          size="small"
          label={label}
          placeholder={WORDS.pick}
          value={fields[key] || null}
          disabled={sending}
          options={[
            // Only once there is a pick to take back.
            ...(fields[key] ? [{ value: NONE, label: WORDS.none }] : []),
            ...values.map((value) => ({ value, label: value })),
          ]}
          onChange={(value) => set({ [key]: value === NONE ? "" : value })}
        />
      }
    />
  );

  return (
    <Screen
      bar={{
        onCancel: sending ? undefined : () => guard.attempt(onClose),
        main: {
          label: WORDS.upload,
          symbol: "upload",
          unmet: hold ?? backworkFileUnmet(fields, { picked: file !== null }),
          pending: sending,
          onPress: () => void send(),
        },
      }}
      header={<Header title={WORDS.title} />}
    >
      <View style={styles.form}>
        {file ? (
          <Group>
            <Row
              lead={
                <FileLead kind={fileKind({ content_type: file.contentType })} />
              }
              title={file.filename}
              meta={formatBytes(file.byteSize)}
              trailing={
                sending ? undefined : (
                  <IconButton
                    size="small"
                    symbol="close"
                    label={WORDS.removeFile}
                    onPress={() => setFile(null)}
                  />
                )
              }
            />
          </Group>
        ) : (
          <View style={styles.adds}>
            {canPickFiles() ? (
              <Button
                symbol="plus"
                label={WORDS.chooseFile}
                onPress={() => void pick("file")}
              />
            ) : null}
            <Button
              symbol="photo"
              label={WORDS.choosePhoto}
              onPress={() => void pick("photo")}
            />
          </View>
        )}
        <View style={styles.inset}>
          {typed("title", WORDS.titleField)}
          <View style={styles.pair}>
            <View style={styles.half}>
              {typed("department_code", WORDS.department)}
            </View>
            <View style={styles.half}>
              {typed("course_number", WORDS.courseNumber)}
            </View>
          </View>
          {typed("professor_name", WORDS.professor)}
        </View>
        <Group>
          {picked("semester", WORDS.semester, SEMESTERS)}
          {picked("year", WORDS.year, backworkYears(new Date()))}
          {picked("assignment_type", WORDS.kind, ASSIGNMENT_TYPES)}
          <TypeRow
            title={WORDS.number}
            kind="number"
            value={fields.assignment_number}
            onChange={(value) => {
              const number = guardIntDraft(value);
              if (number !== undefined) set({ assignment_number: number });
            }}
          />
        </Group>
        <View style={styles.inset}>
          <Field label={WORDS.copy}>
            <Choice
              track="backwork-upload: copy"
              label={WORDS.copy}
              options={COPIES}
              value={
                (fields.document_variant || null) as
                  (typeof COPIES)[number]["value"] | null
              }
              onChange={(value) => set({ document_variant: value })}
            />
          </Field>
          {fields.document_variant === "Student Copy" ? (
            <Text style={styles.line}>{WORDS.studentCopyOnWebLine}</Text>
          ) : null}
        </View>
      </View>
      {guard.dialog}
    </Screen>
  );
}

const styles = StyleSheet.create({
  form: { gap: space[4], paddingTop: space[3] },
  adds: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space[2],
    paddingHorizontal: size.screenInset,
  },
  inset: { paddingHorizontal: size.screenInset, gap: space[3] },
  pair: { flexDirection: "row", gap: space[3] },
  half: { flex: 1 },
  line: { ...text("meta"), color: color.textMuted },
});
