"use client";

import { useState, type ReactNode } from "react";
import { TYPES_LIST_WORDS as SHARED } from "@repo/hooks";
import type { Tell } from "@repo/hooks/use-failure-line";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "@repo/ui/web/button";
import {
  Dialog,
  DialogCancel,
  useDialogBusy,
  useDialogChanged,
} from "../ui/dialog";
import { EmptyPlace } from "@repo/ui/web/empty-place";
import { Field, TextField } from "@repo/ui/web/field";
import { Group, Row } from "../ui/row";
import { ErrorCard } from "@repo/ui/web/error-card";
import { SkeletonRow } from "@repo/ui/web/skeleton";
import { Symbol } from "@repo/ui/web/symbol";
import { tellAs } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RowValue } from "./notifications-page";

/**
 * One view for a settings list of a chapter's kinds of thing (#7922): Event
 * types (`event-types.tsx`) and Document types (`document-types.tsx`). A row
 * opens the type's form; New type adds one; the form's Delete asks first; a
 * role that can't change them reads them as facts. Each kind hands it a
 * small model: its list and gate, its words, its form, and what its rows
 * and form add (a ticket, a describe line, more fields).
 *
 * The phone's is `apps/mobile/frapp/settings/types-list.tsx`. The words the
 * kinds share are `@repo/hooks`' `types-list-words.ts`.
 */

/** A type as the list draws it: every kind has an id and a name. */
export type ListedType = { id: string; name: string };

/** What a kind's list query exposes to the view. */
type TypesListQuery = {
  data: unknown;
  isPending: boolean;
  isError: boolean;
  isFetching: boolean;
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

/** One type's form, as a kind's form hook hands it to the view. */
export type TypeFormView = {
  name: string;
  setName: (name: string) => void;
  nameMax: number;
  unmet: string | null;
  saving: boolean;
  deleting: boolean;
  changed: boolean;
  save: () => Promise<boolean>;
  remove: () => Promise<boolean>;
  /** Under Delete's question: what deleting does. */
  deleteLine: string;
  /** Fields after Name (Event types' points and attendance). */
  fields?: ReactNode;
};

/** A kind's form hook: called once per opened form. */
export type UseTypeForm<T extends ListedType> = (args: {
  type: T | null;
  types: readonly T[];
  tell: Tell;
}) => TypeFormView;

/** The row that opens a kind's list: how many types, opening it. */
export function TypesRow({
  setting,
  title,
  count,
  onOpen,
}: {
  setting: string;
  title: string;
  /** The count once loaded, else null. */
  count: number | null;
  onOpen: () => void;
}) {
  return (
    <Row
      setting={setting}
      title={title}
      onOpen={onOpen}
      trailing={
        <>
          {count !== null ? <RowValue>{SHARED.count(count)}</RowValue> : null}
          <Symbol name="open" size="small" className="fr:text-text-faint" />
        </>
      }
    />
  );
}

const tell = tellAs("types-list: line");

/** The list, opened as a view inside the window. */
export function TypesListView<T extends ListedType>({
  settings,
  words,
  useForm,
  lead,
  meta,
}: {
  settings: TypesListSettings<T>;
  words: TypesListWords;
  useForm: UseTypeForm<T>;
  /** A row's lead (Event types' ticket). */
  lead?: (type: T) => ReactNode;
  /** A row's meta line (what an Event type sets). */
  meta?: (type: T) => ReactNode;
}) {
  const { query, types, canManage, full } = settings;
  const { isOffline } = useNetwork();
  // `null` closed, "new" for New type, else the type being edited.
  const [editing, setEditing] = useState<T | "new" | null>(null);
  const unmet = full ? words.full : isOffline ? OFFLINE_WORD : undefined;

  if (query.isPending) {
    return (
      <Group>
        <SkeletonRow lead="none" />
        <SkeletonRow lead="none" />
      </Group>
    );
  }
  if (query.isError) {
    return (
      <ErrorCard
        title={words.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {canManage ? (
        types.length === 0 ? null : (
          <div>
            <Button
              label={SHARED.newType}
              symbol="plus"
              onClick={() => setEditing("new")}
              unmet={unmet}
            />
          </div>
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
              lead={lead?.(type)}
              title={type.name}
              meta={meta?.(type)}
              onOpen={canManage ? () => setEditing(type) : undefined}
              trailing={
                canManage ? (
                  <Symbol
                    name="open"
                    size="small"
                    className="fr:text-text-faint"
                  />
                ) : undefined
              }
            />
          ))}
        </Group>
      )}
      <Dialog
        open={editing !== null}
        onOpenChange={(open) => (open ? undefined : setEditing(null))}
        title={editing === "new" ? SHARED.newType : SHARED.editType}
      >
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
      </Dialog>
    </div>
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
  const { isOffline } = useNetwork();
  const form = useForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;
  useDialogChanged(form.changed);
  useDialogBusy(form.saving || form.deleting);

  if (confirming && type) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-body fr:text-text">
          {SHARED.deleteTitle(type.name)}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {form.deleteLine}
        </p>
        <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
          <Button
            label={CONTROL_WORDS.cancel}
            variant="quiet"
            onClick={() => setConfirming(false)}
          />
          <Button
            label={SHARED.deleteConfirm}
            variant="danger"
            pending={form.deleting}
            unmet={isOffline ? OFFLINE_WORD : undefined}
            onClick={() =>
              void form.remove().then((done) => {
                if (done) onClose();
              })
            }
          />
        </div>
      </div>
    );
  }

  return (
    <form
      className="fr:flex fr:flex-col fr:gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (unmet || form.saving) return;
        void form.save().then((done) => {
          if (done) onClose();
        });
      }}
    >
      <Field label={SHARED.name}>
        <TextField
          size="base"
          value={form.name}
          maxLength={form.nameMax}
          autoFocus
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      {form.fields}
      <div className="fr:flex fr:items-center fr:gap-2">
        {type ? (
          <Button
            label={words.delete}
            track="types-list: delete"
            variant="quiet"
            onClick={() => setConfirming(true)}
          />
        ) : null}
        <span className="fr:flex-1" />
        <DialogCancel />
        <Button
          label={type ? SHARED.save : words.add}
          track="types-list: save"
          type="submit"
          variant="main"
          unmet={unmet ?? undefined}
          pending={form.saving}
        />
      </div>
    </form>
  );
}
