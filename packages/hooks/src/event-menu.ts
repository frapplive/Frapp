import {
  canAll,
  deleteOffersSeriesChoice,
  DELETE_EVENT_PERMISSIONS,
  EDIT_EVENT_PERMISSIONS,
  EVENT_CREATE_PERMISSIONS,
  madeEvent,
  SERIES_SCOPE_COPY,
} from "@repo/validation";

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

/**
 * What the viewer may do to events, by the API's gates: to any event in the
 * chapter, and as whoever made one ({@link eventGrantsFor}).
 */
export interface EventMenuGrants {
  /** `PATCH /v1/events/:id` on any event: `events:update` with `members:view`. */
  edit: boolean;
  /** `POST /v1/events`: `events:create` with `members:view`. */
  create: boolean;
  /** `DELETE /v1/events/:id` on any event: `events:delete` with `members:view`. */
  delete: boolean;
  /**
   * The viewer's `users.id` when they hold `members:view`, so their own
   * events add Edit and Delete (Paul, 2026-12-16); else null.
   */
  maker: string | null;
}

/** The viewer's grants for the menu, from their permissions and their id. */
export function eventMenuGrantsOf(
  permissions: readonly string[] | undefined,
  viewerId: string | null = null,
): EventMenuGrants {
  return {
    edit: canAll(EDIT_EVENT_PERMISSIONS, permissions),
    create: canAll(EVENT_CREATE_PERMISSIONS, permissions),
    delete: canAll(DELETE_EVENT_PERMISSIONS, permissions),
    maker: madeEvent({ created_by: viewerId }, viewerId, permissions)
      ? viewerId
      : null,
  };
}

/**
 * The grants for one event: whoever made it may also edit and delete it
 * (`mayEditEvent`, `mayDeleteEvent` in `@repo/validation`, as the API's
 * `assertMayUpdate` and `assertMayDelete`).
 */
export function eventGrantsFor(
  grants: EventMenuGrants,
  event: { created_by?: string | null },
): EventMenuGrants {
  const theirs = grants.maker !== null && event.created_by === grants.maker;
  return {
    ...grants,
    edit: grants.edit || theirs,
    delete: grants.delete || theirs,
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

/**
 * The menu as both apps draw it: the common rows, then the page's own (its
 * minutes'), then a line, Delete, and the page's own rare rows (Delete
 * minutes, #7897). `entryFor` makes one app's row.
 */
export function eventMenuEntries<E>(
  keys: readonly EventMenuKey[],
  entryFor: (key: EventMenuKey) => E,
  extra: readonly E[] = [],
  last: readonly E[] = [],
): (E | "separator")[] {
  const entries: (E | "separator")[] = [
    ...keys.filter((key) => key !== "delete").map(entryFor),
    ...extra,
  ];
  const tail = [
    ...(keys.includes("delete") ? [entryFor("delete")] : []),
    ...last,
  ];
  if (tail.length > 0) entries.push("separator", ...tail);
  return entries;
}

/**
 * The one row of a menu that has only one, drawn as its own icon button
 * rather than behind a ⋯ (rulebook: "a menu of one or two items becomes
 * buttons"; #7897). A red row always stays in a menu, asked first.
 */
export function loneMenuRow<E extends { danger?: boolean }>(
  entries: readonly (E | "separator")[] | undefined,
): E | null {
  const rows = (entries ?? []).filter(
    (entry): entry is E => entry !== "separator",
  );
  return rows.length === 1 && !rows[0]!.danger ? rows[0]! : null;
}

/** Whether Delete asks which events: a repeating one that hasn't begun. */
export function eventDeleteAsksWhich(
  event: {
    start_time: string;
    parent_event_id?: string | null;
    recurrence_rule?: string | null;
  },
  now: Date,
): boolean {
  return deleteOffersSeriesChoice(
    {
      start_time: event.start_time,
      parent_event_id: event.parent_event_id ?? null,
      recurrence_rule: event.recurrence_rule ?? null,
    },
    now,
  );
}
