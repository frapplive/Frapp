import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { TYPES_LIST_WORDS as SHARED } from "@repo/hooks";
import type { Tell } from "@repo/hooks/use-failure-line";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { color, space } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { AtInset } from "../ui/edge";
import { EmptyPlace } from "../ui/empty-place";
import { Field, TextField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row, GroupNote } from "../ui/row";
import { Screen } from "../ui/screen";
import { Sheet } from "../ui/sheet";
import { ErrorCard } from "../ui/states";
import { Symbol } from "../ui/symbol";
import { tellAs } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";

/**
 * One screen for a settings list of a chapter's kinds of thing on the phone
 * (#7922): Event types (`event-types.tsx`) and Document types
 * (`document-types.tsx`). New type and a row open a sheet; Delete type asks
 * first; a role that can't change them reads them as facts. Each kind hands
 * it a small model: its list and gate, its words, its form, and what its
 * rows and form add (a colour dot, a describe line, more fields).
 *
 * Web's is `apps/web/frapp/settings/types-list.tsx`. The words the kinds
 * share are `@repo/hooks`' `types-list-words.ts`.
 */

/** A type as the list draws it: every kind has an id and a name. */
export type ListedType = { id: string; name: string };

/** What a kind's list query exposes to the screen. */
type TypesListQuery = {
  isPending: boolean;
  isError: boolean;
  error: unknown;
  refetch: () => unknown;
};

/** A kind's list and who can change it (its `use…TypesSettings`). */
export type TypesListSettings<T extends ListedType> = {
  query: TypesListQuery;
  types: readonly T[];
  canManage: boolean;
  full: boolean;
};

/** What a kind says of its own; the rest is {@link SHARED}. */
export type TypesListWords = {
  title: string;
  failed: string;
  full: string;
  delete: string;
  /** New's submit label: "Add type", or New type when a kind says so. */
  add: string;
};

/** One type's form, as a kind's form hook hands it to the screen. */
type TypeFormView = {
  name: string;
  setName: (name: string) => void;
  nameMax: number;
  unmet: string | null;
  saving: boolean;
  deleting: boolean;
  /** Whether leaving now would throw typing away (the sheet asks first). */
  changed: boolean;
  save: () => Promise<boolean>;
  remove: () => Promise<boolean>;
  /** Under Delete's question: what deleting does. */
  deleteLine: string;
  /**
   * Fields after Name (Event types' points and attendance), handed the
   * form's save for a keyboard's submit. With fields, Name's return key
   * moves on; without, it saves.
   */
  fields?: (submit: () => void) => ReactNode;
};

/** A kind's form hook: called once per opened form. */
export type UseTypeForm<T extends ListedType> = (args: {
  type: T | null;
  types: readonly T[];
  tell: Tell;
}) => TypeFormView;

const tell = tellAs("types-list: line");

export function TypesListScreen<T extends ListedType>({
  backTo,
  settings,
  words,
  useForm,
  line,
  lead,
  meta,
}: {
  backTo: string;
  settings: TypesListSettings<T>;
  words: TypesListWords;
  useForm: UseTypeForm<T>;
  /** A footnote above the list. */
  line?: string;
  /** A row's lead (Event types' colour dot). */
  lead?: (type: T) => ReactNode;
  /** A row's meta line (what an Event type sets). */
  meta?: (type: T) => string;
}) {
  const { query, types, canManage, full } = settings;
  const { isOffline } = useConnection();
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const unmet = full ? words.full : isOffline ? OFFLINE_WORD : null;
  const opens = <Symbol name="open" size="small" tint={color.textFaint} />;

  let body;
  if (query.isError) {
    body = (
      <ErrorCard
        title={words.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
      />
    );
  } else if (query.isPending) {
    body = null;
  } else {
    body = (
      <AtInset style={styles.stack}>
        {line ? <GroupNote>{line}</GroupNote> : null}
        {canManage ? (
          types.length === 0 ? null : (
            <Button
              variant="quiet"
              label={SHARED.newType}
              unmet={unmet}
              onPress={() => setEditing("new")}
            />
          )
        ) : (
          // A role that can't change them reads them as facts.
          <ReadOnlyLine why={SHARED.cantChange} />
        )}
        {types.length === 0 ? (
          <Group>
            <EmptyPlace
              place="types"
              onAdd={canManage ? () => setEditing("new") : undefined}
              unmet={unmet}
            />
          </Group>
        ) : (
          <Group>
            {types.map((type) => (
              <Row
                key={type.id}
                size="base"
                lead={lead?.(type)}
                title={type.name}
                meta={meta?.(type)}
                trailing={canManage ? opens : undefined}
                onOpen={canManage ? () => setEditing(type) : undefined}
              />
            ))}
          </Group>
        )}
      </AtInset>
    );
  }

  return (
    <Screen bar={{ backTo: backTo }} header={<Header title={words.title} />}>
      {body}
      {editing !== null ? (
        <TypeForm
          key={editing === "new" ? "new" : editing.id}
          type={editing === "new" ? null : editing}
          types={types}
          words={words}
          useForm={useForm}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </Screen>
  );
}

function TypeForm<T extends ListedType>({
  type,
  types,
  words,
  useForm,
  onClose,
}: {
  type: T | null;
  types: readonly T[];
  words: TypesListWords;
  useForm: UseTypeForm<T>;
  onClose: () => void;
}) {
  const { isOffline } = useConnection();
  const form = useForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;
  const save = () => {
    if (unmet || form.saving) return;
    void form.save().then((done) => {
      if (done) onClose();
    });
  };
  // A typed draft is never lost to a tap outside or a drag down: the sheet
  // asks first, and has no Done that would close it unsaved.
  return (
    <Sheet
      open
      onClose={onClose}
      title={type ? SHARED.editType : SHARED.newType}
      changed={form.changed}
      commit={{
        label: type ? SHARED.save : words.add,
        track: "types-list: save",
        pending: form.saving,
        unmet,
        onPress: save,
      }}
      options={
        type ? (
          <Button
            track="types-list: delete"
            variant="quietDanger"
            label={words.delete}
            onPress={() => setConfirming(true)}
          />
        ) : null
      }
    >
      <View style={styles.form}>
        <Field label={SHARED.name}>
          <TextField
            autoFocus
            value={form.name}
            maxLength={form.nameMax}
            onChangeText={form.setName}
            {...(form.fields
              ? { returnKeyType: "next" as const }
              : { returnKeyType: "done" as const, onSubmitEditing: save })}
          />
        </Field>
        {form.fields?.(save)}
        {confirming && type ? (
          <Dialog
            track="types-list: delete title"
            open
            title={SHARED.deleteTitle(type.name)}
            line={form.deleteLine}
            onClose={() => setConfirming(false)}
            actions={
              <>
                <Button
                  variant="quiet"
                  label={CONTROL_WORDS.cancel}
                  onPress={() => setConfirming(false)}
                />
                <Button
                  variant="danger"
                  label={SHARED.deleteConfirm}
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
  form: { gap: space[4], paddingBottom: space[4] },
});
