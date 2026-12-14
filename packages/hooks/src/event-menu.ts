"use client";

import {
  canAll,
  DELETE_EVENT_PERMISSIONS,
  EDIT_EVENT_PERMISSIONS,
  EVENT_CREATE_PERMISSIONS,
  SERIES_SCOPE_COPY,
} from "@repo/validation";
import { useMyPermissions } from "./use-user";

/**
 * An event's ⋯ in the new look (#7897), on its page and on Calendar's rows
 * (right click on web, a long press on the phone), as today's event menu
 * offers it (`apps/mobile/lib/events/use-event-menu.tsx`, web's event
 * sheet): Edit, Duplicate, Copy link, then after a line Delete. Web
 * (`apps/web/frapp/events/event-menu.tsx`) and the phone
 * (`apps/mobile/frapp/events/event-menu.tsx`) draw these rows, in this
 * order and these words, so they can't drift. A page folds its minutes'
 * rows in before the line.
 */
export type EventMenuKey = "edit" | "duplicate" | "copyLink" | "delete";

export const EVENT_MENU_WORDS = {
  edit: "Edit event",
  duplicate: "Duplicate",
  copyLink: "Copy link",
  linkCopied: "Link copied",
  copyFailed: "Couldn't copy the link. Copy it from the address bar.",
  delete: "Delete event",
  deleteTitle: "Delete this event?",
  deleteLine: "It comes off the chapter's calendar for everyone.",
  deleteSeriesTitle: SERIES_SCOPE_COPY.deleteTitle,
  deleteSeriesLine: SERIES_SCOPE_COPY.deleteMessage,
  deleteThis: SERIES_SCOPE_COPY.thisEvent,
  deleteUpcoming: SERIES_SCOPE_COPY.allUpcoming,
  /** The Delete button in the question. */
  deleteCommit: "Delete",
  deleted: (name: string) => `${name} was deleted`,
  deleteFailed: "Couldn't delete the event.",
} as const;

/** What the viewer may do to any event in the chapter, by the API's gates. */
export interface EventMenuGrants {
  /** `PATCH /v1/events/:id`: `events:update` with `members:view`. */
  edit: boolean;
  /** `POST /v1/events`: `events:create` with `members:view`. */
  create: boolean;
  /** `DELETE /v1/events/:id`: `events:delete` with `members:view`. */
  delete: boolean;
}

/** The viewer's grants for the menu, read once. All false while loading. */
export function useEventMenuGrants(): EventMenuGrants {
  const permissions = useMyPermissions().data?.permissions as
    readonly string[] | undefined;
  return eventMenuGrantsOf(permissions);
}

export function eventMenuGrantsOf(
  permissions: readonly string[] | undefined,
): EventMenuGrants {
  return {
    edit: canAll(EDIT_EVENT_PERMISSIONS, permissions),
    create: canAll(EVENT_CREATE_PERMISSIONS, permissions),
    delete: canAll(DELETE_EVENT_PERMISSIONS, permissions),
  };
}

/**
 * The menu's rows for this viewer, in order. Copy link is everyone's: the
 * event is one they can see. `withEdit` false leaves Edit out where the
 * page already draws it as its header's button.
 */
export function eventMenuKeys(
  grants: EventMenuGrants,
  options: { withEdit?: boolean } = {},
): EventMenuKey[] {
  const keys: EventMenuKey[] = [];
  if (grants.edit && options.withEdit !== false) keys.push("edit");
  if (grants.create) keys.push("duplicate");
  keys.push("copyLink");
  if (grants.delete) keys.push("delete");
  return keys;
}
