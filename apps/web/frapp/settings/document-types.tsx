"use client";

import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import {
  DOCUMENT_TYPES_WORDS as WORDS,
  useDocumentTypeForm,
  useDocumentTypesSettings,
  type DocumentTypeRow,
} from "@repo/hooks";
import { CONTROL_WORDS, OFFLINE_WORD } from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Field, TextField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { EmptyLine, ErrorCard, SkeletonRow } from "../ui/states";
import { toast } from "../ui/toast";
import { ReadOnlyLine } from "./chapter-profile-field";
import { RowValue } from "./notifications-page";

/**
 * Settings › Chapter › Resources › Documents › Document types (#7900 row
 * 5): the chapter's kinds of document, which Upload offers as its Type. A
 * row opens the type's name; New type adds one; Delete asks first. Built
 * as Event types is (`event-types.tsx`): the same list, dialog and order.
 *
 * The phone's view is `apps/mobile/frapp/settings/document-types.tsx`: the
 * same list, form, words and order. The model is `@repo/hooks`'
 * `document-types-settings.ts`.
 */

/** The row on Resources' Documents tab: how many types, opening the list. */
export function DocumentTypesRow({ onOpen }: { onOpen: () => void }) {
  const { query, types } = useDocumentTypesSettings();
  return (
    <Row
      setting="document-types"
      title={WORDS.title}
      onOpen={onOpen}
      trailing={
        <>
          {query.data !== undefined ? (
            <RowValue>{WORDS.count(types.length)}</RowValue>
          ) : null}
          <ChevronRight
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-faint"
          />
        </>
      }
    />
  );
}

function tell(line: string) {
  toast({ line });
}

/** The list, opened as a view inside the window. */
export function DocumentTypesView() {
  const { query, types, canManage, full } = useDocumentTypesSettings();
  const { isOffline } = useNetwork();
  // `null` closed, "new" for New type, else the type being renamed.
  const [editing, setEditing] = useState<DocumentTypeRow | "new" | null>(null);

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
        title={WORDS.failed}
        error={query.error}
        onRetry={() => void query.refetch()}
        retrying={query.isFetching}
      />
    );
  }

  return (
    <div className="fr:flex fr:flex-col fr:gap-3">
      {canManage ? (
        <div>
          <Button
            onClick={() => setEditing("new")}
            unmet={full ? WORDS.full : isOffline ? OFFLINE_WORD : undefined}
          >
            <Plus aria-hidden="true" className="fr:size-icon-small" />
            {WORDS.newType}
          </Button>
        </div>
      ) : (
        // A role that can't change them reads them as facts.
        <ReadOnlyLine why={WORDS.cantChange} />
      )}
      {types.length === 0 ? (
        <EmptyLine>{WORDS.none}</EmptyLine>
      ) : (
        <Group>
          {types.map((type) => (
            <Row
              key={type.id}
              title={type.name}
              onOpen={canManage ? () => setEditing(type) : undefined}
              trailing={
                canManage ? (
                  <ChevronRight
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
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
        title={editing === "new" ? WORDS.newType : WORDS.editType}
      >
        {editing !== null ? (
          <DocumentTypeForm
            key={editing === "new" ? "new" : editing.id}
            type={editing === "new" ? null : editing}
            types={types}
            onClose={() => setEditing(null)}
          />
        ) : null}
      </Dialog>
    </div>
  );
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
  const { isOffline } = useNetwork();
  const form = useDocumentTypeForm({ type, types, tell });
  const [confirming, setConfirming] = useState(false);
  const unmet = isOffline ? OFFLINE_WORD : form.unmet;

  if (confirming && type) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        <p className="fr:m-0 fr:text-body fr:text-text">
          {WORDS.deleteTitle(type.name)}
        </p>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {WORDS.deleteLine}
        </p>
        <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
          <Button variant="quiet" onClick={() => setConfirming(false)}>
            {CONTROL_WORDS.cancel}
          </Button>
          <Button
            variant="danger"
            pending={form.deleting}
            unmet={isOffline ? OFFLINE_WORD : undefined}
            onClick={() =>
              void form.remove().then((done) => {
                if (done) onClose();
              })
            }
          >
            {WORDS.deleteConfirm}
          </Button>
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
      <Field label={WORDS.name}>
        <TextField
          size="base"
          value={form.name}
          maxLength={form.nameMax}
          autoFocus
          onChange={(event) => form.setName(event.target.value)}
        />
      </Field>
      <div className="fr:flex fr:items-center fr:gap-2">
        {type ? (
          <Button variant="quiet" onClick={() => setConfirming(true)}>
            {WORDS.delete}
          </Button>
        ) : null}
        <span className="fr:flex-1" />
        <Button variant="quiet" onClick={onClose}>
          {CONTROL_WORDS.cancel}
        </Button>
        <Button
          type="submit"
          variant="main"
          unmet={unmet ?? undefined}
          pending={form.saving}
        >
          {type ? WORDS.save : WORDS.newType}
        </Button>
      </div>
    </form>
  );
}
