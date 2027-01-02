"use client";

import { useMemo } from "react";
import { formatChangedDay } from "@repo/formatting";
import {
  eventLimitsAudience,
  eventNoBaseRoleAttendance,
  eventOthersInvited,
  NO_BASE_ROLE_LABEL,
} from "@repo/validation";
import { memberLabel } from "./display-names";
import { canTryAgain } from "./error-copy";
import { documentChangedAt } from "./resources-browse";
import { useWhoChoices, useWhoLooks, type WhoLook } from "./event-who-choices";
import {
  RESOURCE_AUDIENCE_EVERYONE,
  RESOURCE_AUDIENCE_LIMITED,
  resourceWhere,
} from "./resources-browse";
import {
  RESOURCES_WORDS,
  menuFolderOf,
  type ResourceDocumentRow,
  type ResourcesIndex,
} from "./resources-view";
import { useDocumentAccessOptions } from "./use-documents";
import { useEvent } from "./use-events";
import { useNowDate } from "./use-now";

/**
 * What a file says about itself, on web and the phone alike: under its name
 * when it is open, and as Details from any menu (Paul, 2026-12-21: "show
 * roles or names, not whatever this is"). The event it was uploaded to or
 * its folder, who added it and when, and who can see it, each role and
 * person by name.
 */

/** One line of a file's facts: what it says, and its answer. */
export interface FileFact {
  label: string;
  value: string;
  /** The event the answer opens. */
  eventId?: string;
}

/** Someone a file is open to: a role, a tier or a class, or one person. */
export interface FileReader {
  key: string;
  name: string;
  /** A person's face; a set has none. */
  look: WhoLook | null;
}

type EventInvite = Parameters<typeof eventOthersInvited>[0] & {
  id: string;
  name: string;
};

/** How ids become names, from the chapter's roles, tiers and roster. */
export interface FileNames {
  /** A `tier:`, `role:` or `group:` entry's name; null when it has none now. */
  entry: (entry: string) => string | null;
  person: (userId: string) => string;
  look: (userId: string) => WhoLook;
}

/** Everyone an event invites is named; the rest of the chapter is one line. */
const EVERYONE_INVITED = "Everyone invited";

export function fileFacts(
  doc: ResourceDocumentRow,
  index: ResourcesIndex,
  {
    now,
    event,
    person,
  }: {
    now: Date;
    /** The event it was uploaded to, when this member can open it. */
    event: Pick<EventInvite, "id" | "name"> | null;
    person: (userId: string) => string;
  },
): FileFact[] {
  const changed = formatChangedDay(documentChangedAt(doc), now);
  const added = formatChangedDay(doc.created_at, now);
  const facts: FileFact[] = [
    event
      ? {
          label: RESOURCES_WORDS.detailsEvent,
          value: event.name,
          eventId: event.id,
        }
      : {
          label: RESOURCES_WORDS.detailsWhere,
          value: resourceWhere(index, doc) ?? RESOURCES_WORDS.top,
        },
  ];
  if (doc.uploaded_by && !doc.drive_file_id) {
    facts.push({
      label: RESOURCES_WORDS.detailsAddedBy,
      value: person(doc.uploaded_by),
    });
  }
  if (added) facts.push({ label: RESOURCES_WORDS.detailsAdded, value: added });
  if (changed && changed !== added) {
    facts.push({ label: RESOURCES_WORDS.detailsChanged, value: changed });
  }
  if (doc.drive_file_id) {
    facts.push({
      label: RESOURCES_WORDS.detailsFrom,
      value: RESOURCES_WORDS.fromDrive,
    });
  }
  return facts;
}

const reader = (name: string): FileReader => ({ key: name, name, look: null });

/** Whether every entry of `inner` is on `outer`. */
const within = (inner: readonly string[], outer: readonly string[]) => {
  const held = new Set(outer.map((entry) => entry.toLowerCase()));
  return inner.every((entry) => held.has(entry.toLowerCase()));
};

/**
 * Who can see a file (`chapter-docs.md` § Who can see, § Event files). A
 * file uploaded to an event is whoever the event invites. Any other needs
 * its folder's list and its own passed, so with two lists the narrower is
 * named when it sits inside the other. "Limited" is left for what can't be
 * named: two lists that only overlap, a folder or an event this member
 * can't see, and a name the chapter no longer has.
 */
export function fileReaders(
  doc: ResourceDocumentRow,
  index: ResourcesIndex,
  event: EventInvite | null,
  names: FileNames,
): FileReader[] {
  const sets = (entries: readonly string[]): FileReader[] => {
    const named = [...new Set(entries.map((entry) => names.entry(entry)))];
    const known = named.filter((name): name is string => name !== null);
    return [
      ...known.map(reader),
      ...(known.length < named.length
        ? [reader(RESOURCE_AUDIENCE_LIMITED)]
        : []),
    ];
  };
  const and = (first: FileReader[]): FileReader[] => {
    const shown = new Set(first.map((one) => one.key));
    return [
      ...first,
      ...sets(doc.also_seen_by ?? []).filter((one) => !shown.has(one.key)),
    ];
  };

  if (doc.event_id) {
    if (!event) return and([reader(RESOURCE_AUDIENCE_LIMITED)]);
    if (eventOthersInvited(event)) {
      const leavesOut =
        eventLimitsAudience(event) ||
        (event.attendance_picks?.not_invited.length ?? 0) > 0;
      return leavesOut
        ? and([reader(EVERYONE_INVITED)])
        : [reader(RESOURCE_AUDIENCE_EVERYONE)];
    }
    const picks = event.attendance_picks;
    const roles = sets([
      ...(picks?.required ?? event.required_role_ids ?? []),
      ...(picks?.optional ?? event.optional_role_ids ?? []),
    ]);
    const noBaseRole = eventNoBaseRoleAttendance(event);
    if (noBaseRole && noBaseRole !== "not_invited") {
      roles.push(reader(NO_BASE_ROLE_LABEL));
    }
    const people = [
      ...new Set([
        ...(event.required_user_ids ?? []),
        ...(event.optional_user_ids ?? []),
      ]),
    ].map((id) => ({
      key: id,
      name: names.person(id),
      look: names.look(id),
    }));
    return and([...roles, ...people]);
  }

  const folder = menuFolderOf(index, doc);
  if (doc.folder && !folder) return and([reader(RESOURCE_AUDIENCE_LIMITED)]);
  const own = doc.who_can_see ?? null;
  const folders = folder?.who_can_see ?? null;
  if (own === null && folders === null) {
    return [reader(RESOURCE_AUDIENCE_EVERYONE)];
  }
  if (own === null || folders === null) return and(sets(own ?? folders ?? []));
  if (within(own, folders)) return and(sets(own));
  if (within(folders, own)) return and(sets(folders));
  return and([reader(RESOURCE_AUDIENCE_LIMITED)]);
}

/**
 * A file's facts and its readers, read only where they are drawn: mount it
 * with the panel, not the page. `readers` is null while their names load.
 */
export function useFileFacts(
  doc: ResourceDocumentRow,
  index: ResourcesIndex,
): { facts: FileFact[]; readers: FileReader[] | null } {
  const now = useNowDate();
  const event = useEvent(doc.event_id ?? "");
  const who = useWhoChoices();
  const lookOf = useWhoLooks();
  // A pledge class or class year is named only by the list the who-can-see
  // picker reads, which the server gives to whoever may add a file.
  const lists = [
    ...(doc.who_can_see ?? []),
    ...(doc.also_seen_by ?? []),
    ...(menuFolderOf(index, doc)?.who_can_see ?? []),
  ];
  const byGroup = lists.some((entry) =>
    entry.toLowerCase().startsWith("group:"),
  );
  const access = useDocumentAccessOptions({ enabled: byGroup });
  const options = access.data?.options;
  const { choices, nameOf } = who;
  const names = useMemo<FileNames>(() => {
    const named = new Map<string, string>();
    for (const choice of choices) {
      if (choice.kind !== "role") continue;
      named.set(choice.id.toLowerCase(), choice.name);
      named.set(`role:${choice.id}`.toLowerCase(), choice.name);
    }
    for (const option of options ?? []) {
      named.set(option.entry.toLowerCase(), option.name);
    }
    return {
      entry: (entry) => named.get(entry.toLowerCase()) ?? null,
      person: (userId) => nameOf("person", userId) || memberLabel(null, userId),
      look: lookOf,
    };
  }, [choices, nameOf, options, lookOf]);

  // Only what names these readers is waited for: another page can be reading
  // the picker's list when nothing here needs it. An event that couldn't be
  // reached may invite everyone, so it isn't told as one they can't see.
  const loading =
    who.loading ||
    (byGroup && access.isPending) ||
    (!!doc.event_id &&
      !event.data &&
      (event.isPending || canTryAgain(event.error)));
  const invite = (event.data ?? null) as EventInvite | null;
  return {
    facts: fileFacts(doc, index, {
      now,
      event: invite,
      person: names.person,
    }),
    readers: loading ? null : fileReaders(doc, index, invite, names),
  };
}
