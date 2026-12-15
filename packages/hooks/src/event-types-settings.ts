"use client";

import { useState } from "react";
import {
  DEFAULT_POINT_WORDS,
  EVENT_TYPE_NAME_MAX_LENGTH,
  EVENT_TYPES_MAX,
  LOCKED_WORDS,
  TYPE_NAME_NEEDED,
  can,
  describeEventTypeSets,
  eventTypeDeleteConsequence,
  eventTypePoints,
  eventTypePointsInvalid,
  raised,
  tidyTypeName,
  type PointWords,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { errorCopy } from "./error-copy";
import {
  useCreateEventType,
  useDeleteEventType,
  useEventTypes,
  useUpdateEventType,
  type EventType,
} from "./use-event-types";
import { usePointWords } from "./use-point-words";
import { useMyPermissions } from "./use-user";

/**
 * Settings › Chapter › Calendar › Events › Event types (3F8, #7450;
 * R12Map's "Event types" chip on Calendar): the chapter's kinds of event,
 * moved here from inside New event, where today's form also edits them.
 * Each type sets the points and attendance an event picking it starts with
 * (`spec/behavior/events.md` § Event types). Its colour is the server's
 * (`color_key`), drawn and not picked here.
 *
 * Web's view (`apps/web/frapp/settings/event-types.tsx`) and the phone's
 * (`apps/mobile/frapp/settings/event-types.tsx`) both draw this model.
 */
export const EVENT_TYPES_WORDS = {
  title: "Event types",
  count: (count: number) =>
    count === 1 ? "1 type" : `${count.toLocaleString("en-US")} types`,
  /** Each word that counts points takes the chapter's own (#7551). */
  line: (words: PointWords) =>
    `Picking a type in New event fills in its ${words.points} and attendance. Events already made keep their own.`,
  none: "No event types yet.",
  failed: "Couldn't load the event types.",
  newType: "New type",
  editType: "Edit type",
  name: "Name",
  points: (words: PointWords) => raised(words.points),
  attendance: "Attendance",
  optional: "Optional",
  required: "Required",
  save: "Save",
  add: "Add type",
  delete: "Delete type",
  deleteTitle: (name: string) => `Delete ${name}?`,
  deleteLine: eventTypeDeleteConsequence,
  deleteConfirm: "Delete",
  full: `Limit reached · ${EVENT_TYPES_MAX}`,
  nameTaken: "Name already used",
  unchanged: "No changes",
  saveFailed: "Couldn't save the type.",
  deleteFailed: "Couldn't delete the type.",
  /** Under the list for a viewer who can't change it. */
  cantChange: LOCKED_WORDS.why,
  offline: CHAPTER_CHANNELS_WORDS.offline,
  describe: describeEventTypeSets,
} as const;

/** Who may add, edit and delete a type: the routes' `events:update`. */
export function canManageEventTypes(
  permissions: readonly string[] | null | undefined,
): boolean {
  return can("events:update", permissions ?? []);
}

/** The list, with who can change it. */
export function useEventTypesSettings() {
  const query = useEventTypes();
  const granted = useMyPermissions().data?.permissions;
  const types: EventType[] = Array.isArray(query.data) ? query.data : [];
  return {
    query,
    types,
    canManage: canManageEventTypes(granted as string[] | undefined),
    full: types.length >= EVENT_TYPES_MAX,
  };
}

/** What the form holds: the field as typed, not yet parsed. */
export type EventTypeFormDraft = {
  name: string;
  points: string;
  required: boolean;
};

function draftOf(type: EventType | null): EventTypeFormDraft {
  return type
    ? {
        name: type.name,
        points: String(type.point_value),
        required: type.is_mandatory,
      }
    : { name: "", points: "0", required: false };
}

/**
 * Why the form can't save yet, or `null`: a name left empty, points that
 * aren't a whole number, a name another type has (the server tells names
 * apart case-folded), or, editing, nothing changed.
 */
export function eventTypeDraftUnmet(
  draft: EventTypeFormDraft,
  type: EventType | null,
  types: readonly EventType[],
  words: PointWords = DEFAULT_POINT_WORDS,
): string | null {
  const name = tidyTypeName(draft.name);
  if (!name) return TYPE_NAME_NEEDED;
  const points = eventTypePoints(draft.points);
  if (points === undefined) return eventTypePointsInvalid(words);
  const key = name.toLocaleLowerCase();
  if (
    types.some(
      (other) =>
        other.id !== type?.id && other.name.toLocaleLowerCase() === key,
    )
  ) {
    return EVENT_TYPES_WORDS.nameTaken;
  }
  if (
    type &&
    name === type.name &&
    points === type.point_value &&
    draft.required === type.is_mandatory
  ) {
    return EVENT_TYPES_WORDS.unchanged;
  }
  return null;
}

/**
 * One type's form, new (`type` null) or an edit: the draft, why it can't
 * save, and the save and delete, each resolving whether it landed and
 * handing a failure's sentence to `tell`.
 */
export function useEventTypeForm({
  type,
  types,
  tell,
}: {
  type: EventType | null;
  types: readonly EventType[];
  tell: (line: string) => void;
}) {
  const [opened] = useState<EventTypeFormDraft>(() => draftOf(type));
  const [draft, setDraft] = useState<EventTypeFormDraft>(opened);
  const create = useCreateEventType();
  const update = useUpdateEventType();
  const remove = useDeleteEventType();
  const words = usePointWords();
  const unmet = eventTypeDraftUnmet(draft, type, types, words);
  return {
    draft,
    set: (patch: Partial<EventTypeFormDraft>) =>
      setDraft((current) => ({ ...current, ...patch })),
    unmet,
    /** Whether leaving now would throw typing away (the unsaved guard). */
    changed:
      draft.name.trim() !== opened.name.trim() ||
      draft.points.trim() !== opened.points ||
      draft.required !== opened.required,
    nameMax: EVENT_TYPE_NAME_MAX_LENGTH,
    saving: create.isPending || update.isPending,
    deleting: remove.isPending,
    save: async (): Promise<boolean> => {
      if (unmet) return false;
      const body = {
        name: tidyTypeName(draft.name),
        point_value: eventTypePoints(draft.points) ?? 0,
        is_mandatory: draft.required,
      };
      try {
        if (type) await update.mutateAsync({ id: type.id, body });
        else await create.mutateAsync(body);
        return true;
      } catch (error) {
        tell(errorCopy(error, EVENT_TYPES_WORDS.saveFailed));
        return false;
      }
    },
    remove: async (): Promise<boolean> => {
      if (!type) return false;
      try {
        await remove.mutateAsync(type.id);
        return true;
      } catch (error) {
        tell(errorCopy(error, EVENT_TYPES_WORDS.deleteFailed));
        return false;
      }
    },
  };
}
