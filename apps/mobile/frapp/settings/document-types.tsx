import {
  DOCUMENT_TYPES_WORDS as WORDS,
  useDocumentTypeForm,
  useDocumentTypesSettings,
  type DocumentTypeRow,
} from "@repo/hooks";
import { TypesListScreen, type UseTypeForm } from "./types-list";

/**
 * Settings › Chapter › Resources › Documents › Document types on the phone
 * (#7900 row 5): the same list, form, words and order as web's
 * `apps/web/frapp/settings/document-types.tsx`. Drawn by the shared types
 * list (`types-list.tsx`, #7922), as Event types is. The model is
 * `@repo/hooks`' `document-types-settings.ts`.
 */
export function DocumentTypesScreen({ backTo }: { backTo: string }) {
  return (
    <TypesListScreen
      backTo={backTo}
      settings={useDocumentTypesSettings()}
      words={LIST_WORDS}
      useForm={useDocumentTypeFormView}
    />
  );
}

/** New's submit label is the kind's New type, not Add type. */
const LIST_WORDS = { ...WORDS, add: WORDS.newType };

/** A document type's form: its name alone. */
const useDocumentTypeFormView: UseTypeForm<DocumentTypeRow> = (args) => {
  const form = useDocumentTypeForm(args);
  return {
    ...form,
    changed: form.name !== (args.type?.name ?? ""),
    deleteLine: WORDS.deleteLine,
  };
};
