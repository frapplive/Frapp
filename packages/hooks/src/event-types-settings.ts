"use client";

import { TYPES_LIST_WORDS } from "./types-list-words";
import { useState } from "react";
import {
  DEFAULT_POINT_WORDS,
  EVENT_TYPE_NAME_MAX_LENGTH,
  EVENT_TYPES_MAX,
  TYPE_NAME_NEEDED,
  can,
  describeEventTypeSets,
  eventTypeDeleteConsequence,
  eventTypePoints,
  eventTypePointsInvalid,
  isModuleEnabled,
  raised,
  tidyTypeName,
  type PointWords,
} from "@repo/validation";
import { CHAPTER_CHANNELS_WORDS } from "./chapter-channels";
import { useChatOnly } from "./chapter-gates";
import { failureLine } from "./error-copy";
import { useCurrentChapter } from "./use-chapters";
import {
  useCreateEventType,
  useDeleteEventType,
  useEventTypes,
  useUpdateEventType,
  type EventType,
} from "./use-event-types";
import { usePointWords } from "./use-point-words";
import { useMyPermissions } from "./use-user";
import type { Tell } from "./use-failure-line";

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
  ...TYPES_LIST_WORDS,
  title: "Event types",
  /** Each word that counts points takes the chapter's own (#7551). */
  /** One line (#5581): events already made keep their own. */
  line: (words: PointWords) =>
    `New events take a type's ${words.points} and attendance.`,
  none: "No event types yet.",
  failed: "Couldn't load the event types.",
  points: (words: PointWords) => raised(words.points),
  attendance: "Attendance",
  optional: "Optional",
  required: "Required",
  study: "Counts as study hours",
  add: "Add type",
  delete: "Delete type",
  deleteLine: eventTypeDeleteConsequence,
  full: `Limit reached · ${EVENT_TYPES_MAX}`,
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
  const chatOnly = useChatOnly();
  const granted = useMyPermissions().data?.permissions;
  const types: EventType[] = Array.isArray(query.data) ? query.data : [];
  return {
    query,
    types,
    canManage:
      !chatOnly && canManageEventTypes(granted as string[] | undefined),
    full: types.length >= EVENT_TYPES_MAX,
  };
}

/** What the form holds: the field as typed, not yet parsed. */
export type EventTypeFormDraft = {
  name: string;
  points: string;
  required: boolean;
  study: boolean;
};

function draftOf(type: EventType | null): EventTypeFormDraft {
  return type
    ? {
        name: type.name,
        points: String(type.point_value),
        required: type.is_mandatory,
        study: type.counts_study_hours,
      }
    : { name: "", points: "0", required: false, study: false };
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
    draft.required === type.is_mandatory &&
    draft.study === type.counts_study_hours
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
  tell: Tell;
}) {
  const [opened] = useState<EventTypeFormDraft>(() => draftOf(type));
  const [draft, setDraft] = useState<EventTypeFormDraft>(opened);
  const create = useCreateEventType();
  const update = useUpdateEventType();
  const remove = useDeleteEventType();
  const chapter = useCurrentChapter().data as
    { enabled_modules?: Record<string, boolean> | null } | undefined;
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
      draft.required !== opened.required ||
      draft.study !== opened.study,
    nameMax: EVENT_TYPE_NAME_MAX_LENGTH,
    /** Counts as study hours is offered only where the chapter keeps hours. */
    hoursOn: isModuleEnabled(chapter?.enabled_modules, "hours"),
    saving: create.isPending || update.isPending,
    deleting: remove.isPending,
    save: async (): Promise<boolean> => {
      if (unmet) return false;
      const body = {
        name: tidyTypeName(draft.name),
        point_value: eventTypePoints(draft.points) ?? 0,
        is_mandatory: draft.required,
        counts_study_hours: draft.study,
      };
      try {
        if (type) await update.mutateAsync({ id: type.id, body });
        else await create.mutateAsync(body);
        return true;
      } catch (error) {
        tell(failureLine(error, EVENT_TYPES_WORDS.saveFailed), "failed");
        return false;
      }
    },
    remove: async (): Promise<boolean> => {
      if (!type) return false;
      try {
        await remove.mutateAsync(type.id);
        return true;
      } catch (error) {
        tell(failureLine(error, EVENT_TYPES_WORDS.deleteFailed), "failed");
        return false;
      }
    },
  };
}
