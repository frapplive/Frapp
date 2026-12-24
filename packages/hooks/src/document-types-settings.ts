"use client";

import { TYPES_LIST_WORDS } from "./types-list-words";
import { useState } from "react";
import {
  DOCUMENT_TYPE_DELETE_CONSEQUENCE,
  DOCUMENT_TYPE_NAME_MAX_LENGTH,
  DOCUMENT_TYPES_MAX,
  TYPE_DELETE,
  TYPE_NAME_NEEDED,
  TYPE_NONE,
  can,
  documentTypeKey,
  tidyTypeName,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import {
  useCreateDocumentType,
  useDeleteDocumentType,
  useDocumentTypes,
  useUpdateDocumentType,
  type DocumentTypeRow,
} from "./use-documents";
import { useMyPermissions } from "./use-user";
import type { Tell } from "./use-failure-line";

/**
 * Settings › Chapter › Resources › Documents › Document types (#7900 row
 * 5): the chapter's kinds of document, which Upload offers as its Type
 * (`spec/behavior/chapter-docs.md` § Document types). Today's app edits
 * them from inside the upload panel's Type menu; the new look keeps the
 * list here, as Event types sits under Calendar, and Upload only picks
 * one.
 *
 * Web's view (`apps/web/frapp/settings/document-types.tsx`) and the
 * phone's (`apps/mobile/frapp/settings/document-types.tsx`) both draw this
 * model, and both uploads (`resources/resource-upload*.tsx`) read
 * {@link documentTypeChoices}.
 */
export const DOCUMENT_TYPES_WORDS = {
  ...TYPES_LIST_WORDS,
  title: "Document types",
  none: "No document types yet.",
  failed: "Couldn't load the document types.",
  delete: TYPE_DELETE,
  deleteLine: DOCUMENT_TYPE_DELETE_CONSEQUENCE,
  full: `Limit reached · ${DOCUMENT_TYPES_MAX}`,
  offline: CHAPTER_CHANNELS_WORDS.offline,
  /** Upload's Type picker. */
  type: "Type",
  noType: TYPE_NONE,
} as const;

/** Who may add, rename and delete a type: the routes' `chapter_docs:manage`. */
export function canManageDocumentTypes(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("chapter_docs:manage", permissions ?? []);
}

/** The list as an array, whatever the query holds. */
export function documentTypeRows(data: unknown): DocumentTypeRow[] {
  return Array.isArray(data) ? (data as DocumentTypeRow[]) : [];
}

/** A cleared pick: a picker's options need a value, and no type is named it. */
export const NO_DOCUMENT_TYPE = "\u0000none";

/** Upload's Type choices: No type, then the chapter's types in order. */
export function documentTypeChoices(
  types: readonly DocumentTypeRow[],
): { value: string; label: string }[] {
  return [
    { value: NO_DOCUMENT_TYPE, label: DOCUMENT_TYPES_WORDS.noType },
    ...types.map((type) => ({ value: type.name, label: type.name })),
  ];
}

/** The list, with who can change it. */
export function useDocumentTypesSettings() {
  const query = useDocumentTypes();
  const chatOnly = useChatOnly();
  const granted = useMyPermissions().data?.permissions;
  const types = documentTypeRows(query.data);
  return {
    query,
    types,
    canManage:
      !chatOnly && canManageDocumentTypes(granted as string[] | undefined),
    full: types.length >= DOCUMENT_TYPES_MAX,
  };
}

/**
 * Why the form can't save yet, or `null`: a name left empty, a name another
 * type has (told apart as the server tells them, `documentTypeKey`), or,
 * editing, nothing changed.
 */
export function documentTypeDraftUnmet(
  name: string,
  type: DocumentTypeRow | null,
  types: readonly DocumentTypeRow[],
): string | null {
  const tidy = tidyTypeName(name);
  if (!tidy || documentTypeKey(tidy) === "") return TYPE_NAME_NEEDED;
  const key = documentTypeKey(tidy);
  if (
    types.some(
      (other) => other.id !== type?.id && documentTypeKey(other.name) === key,
    )
  ) {
    return DOCUMENT_TYPES_WORDS.nameTaken;
  }
  if (type && tidy === type.name) return DOCUMENT_TYPES_WORDS.unchanged;
  return null;
}

/**
 * One type's form, new (`type` null) or a rename: the name, why it can't
 * save, and the save and delete, each resolving whether it landed and
 * handing a failure's sentence to `tell`.
 */
export function useDocumentTypeForm({
  type,
  types,
  tell,
}: {
  type: DocumentTypeRow | null;
  types: readonly DocumentTypeRow[];
  tell: Tell;
}) {
  const [name, setName] = useState(type?.name ?? "");
  const create = useCreateDocumentType();
  const update = useUpdateDocumentType();
  const remove = useDeleteDocumentType();
  const unmet = documentTypeDraftUnmet(name, type, types);
  return {
    name,
    setName,
    changed: name !== (type?.name ?? ""),
    unmet,
    nameMax: DOCUMENT_TYPE_NAME_MAX_LENGTH,
    saving: create.isPending || update.isPending,
    deleting: remove.isPending,
    save: async (): Promise<boolean> => {
      if (unmet) return false;
      try {
        if (type) {
          await update.mutateAsync({ id: type.id, name: tidyTypeName(name) });
        } else {
          await create.mutateAsync({ name: tidyTypeName(name) });
        }
        return true;
      } catch (error) {
        tell(failureLine(error, DOCUMENT_TYPES_WORDS.saveFailed), "failed");
        return false;
      }
    },
    remove: async (): Promise<boolean> => {
      if (!type) return false;
      try {
        await remove.mutateAsync(type.id);
        return true;
      } catch (error) {
        tell(failureLine(error, DOCUMENT_TYPES_WORDS.deleteFailed), "failed");
        return false;
      }
    },
  };
}
