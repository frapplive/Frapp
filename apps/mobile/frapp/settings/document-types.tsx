import { useState } from "react";
import { StyleSheet, View } from "react-native";
import {
  DOCUMENT_TYPES_WORDS as WORDS,
  useDocumentTypeForm,
  useDocumentTypesSettings,
  type DocumentTypeRow,
} from "@repo/hooks";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { Sheet } from "../ui/sheet";
import { EmptyLine, ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { toast } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";

/**
 * Settings › Chapter › Resources › Documents › Document types on the phone
 * (#7900 row 5): the same list, form, words and order as web's
 * `apps/web/frapp/settings/document-types.tsx`. New type and a row open a
 * sheet; Delete type asks first. The model is `@repo/hooks`'
 * `document-types-settings.ts`.
 */
export function DocumentTypesScreen({ backTo }: { backTo: string }) {
  const { query, types, canManage, full } = useDocumentTypesSettings();
  const { isOffline } = useConnection();
  const [editing, setEditing] = useState<DocumentTypeRow | "new" | null>(null);
  const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

  let body;
  if (query.isError) {
    body = (
      <ErrorCard
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.isPending) {
    body = null;
  } else {
    body = (
      <View style={styles.stack}>
        {canManage ? (
          <Button
            variant="quiet"
            size="base"
            label={WORDS.newType}
            unmet={full ? WORDS.full : isOffline ? OFFLINE_WORD : null}
            onPress={() => setEditing("new")}
          />
        ) : (
          // A role that can't change them reads them as facts.
          <ReadOnlyLine why={WORDS.cantChange} />
        )}
        {types.length === 0 ? (
          <EmptyLine line={WORDS.none} />
        ) : (
          <Group>
            {types.map((type) => (
              <Row
                key={type.id}
                size="base"
                title={type.name}
                trailing={canManage ? opens : undefined}
                onOpen={canManage ? () => setEditing(type) : undefined}
              />
            ))}
          </Group>
        )}
      </View>
    );
  }

  return (
    <Screen header={<Header lead="back" backTo={backTo} title={WORDS.title} />}>
      {body}
      {editing !== null ? (
        <DocumentTypeForm
          key={editing === "new" ? "new" : editing.id}
          type={editing === "new" ? null : editing}
          types={types}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  );
}

function tell(line: string) {
  toast({ line });
}

function DocumentTypeForm({
  type,
  types,
  onClose,
}: {
  type: DocumentTypeRow | null;
  types: readonly DocumentTypeRow[];
  onClose: () => void;
}) {
  const { isOffline } = useConnection();
  const form = useDocumentTypeForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;
  const save = () => {
    if (unmet || form.saving) return;
    void form.save().then((done) => {
      if (done) onClose();
    });
  };
  // A typed name is never lost to a tap outside or a drag down: the sheet
  // asks first, and has no Done that would close it unsaved.
  const changed = form.name !== (type?.name ?? "");
  return (
    <Sheet
      open
      onClose={onClose}
      title={type ? WORDS.editType : WORDS.newType}
      changed={changed}
    >
      <View style={styles.form}>
        <Field label={WORDS.name}>
          <TextField
            size="base"
            autoFocus
            value={form.name}
            maxLength={form.nameMax}
            onChangeText={form.setName}
            returnKeyType="done"
            onSubmitEditing={save}
          />
        </Field>
        <Button
          variant="main"
          label={type ? WORDS.save : WORDS.newType}
          pending={form.saving}
          unmet={unmet}
          onPress={save}
        />
        {type ? (
          <Button
            variant="quietDanger"
            label={WORDS.delete}
            onPress={() => setConfirming(true)}
          />
        ) : null}
        {confirming && type ? (
          <Dialog
            open
            title={WORDS.deleteTitle(type.name)}
            line={WORDS.deleteLine}
            onClose={() => setConfirming(false)}
            actions={
              <>
                <Button
                  variant="quiet"
                  size="base"
                  label={CONTROL_WORDS.cancel}
                  onPress={() => setConfirming(false)}
                />
                <Button
                  variant="danger"
                  size="base"
                  label={WORDS.deleteConfirm}
                  pending={form.deleting}
                  unmet={isOffline ? OFFLINE_WORD : null}
                  onPress={() =>
                    void form.remove().then((done) => {
                      setConfirming(false);
                      if (done) onClose();
                    })
                  }
                />
              </>
            }
          />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  form: { gap: space[4], paddingHorizontal: space[4], paddingBottom: space[4] },
});
