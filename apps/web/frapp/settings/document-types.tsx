"use client";

import {
  DOCUMENT_TYPES_WORDS as WORDS,
  useDocumentTypeForm,
  useDocumentTypesSettings,
  type DocumentTypeRow,
} from "@repo/hooks";
import { TypesListView, TypesRow, type UseTypeForm } from "./types-list";

/**
 * Settings › Chapter › Resources › Documents › Document types (#7900 row
 * 5): the chapter's kinds of document, which Upload offers as its Type. A
 * row opens the type's name; New type adds one; Delete asks first. Drawn by
 * the shared types list (`types-list.tsx`, #7922), as Event types is.
 *
 * The phone's view is `apps/mobile/frapp/settings/document-types.tsx`: the
 * same list, form, words and order. The model is `@repo/hooks`'
 * `document-types-settings.ts`.
 */

/** The row on Resources' Documents tab: how many types, opening the list. */
export function DocumentTypesRow({ onOpen }: { onOpen: () => void }) {
  const { query, types } = useDocumentTypesSettings();
  return (
    <TypesRow
      setting="document-types"
      title={WORDS.title}
      count={query.data !== undefined ? types.length : null}
      onOpen={onOpen}
    />
  );
}

/** A document type's form: its name alone. */
const useDocumentTypeFormView: UseTypeForm<DocumentTypeRow> = (args) => {
  const form = useDocumentTypeForm(args);
  return {
    ...form,
    changed: form.name !== (args.type?.name ?? ""),
    deleteLine: WORDS.deleteLine,
  };
};

/** New's submit label is the kind's New type, not Add type. */
const LIST_WORDS = { ...WORDS, add: WORDS.newType };

/** The list, opened as a view inside the window. */
export function DocumentTypesView() {
  return (
    <TypesListView
      settings={useDocumentTypesSettings()}
      words={LIST_WORDS}
      useForm={useDocumentTypeFormView}
    />
  );
}
