import { formatChangedDay, formatDay, formatDayTime } from "@repo/formatting";
import {
  backworkCourseCode,
  plainRecordMentions,
  writableEmail,
} from "@repo/validation";
import { memberLabel } from "./display-names";
import { jumpableChannels, rankChannelMatches } from "./channel-jump";
import type { FileKind } from "./document-library";
import { FILE_KIND_WORD } from "./resources-browse";
import {
  SETTINGS_PHONE_LINKS,
  findSettings,
  isSettingsPageBuilt,
  settingsPageTitle,
  type SettingsLink,
  type SettingsPagesContext,
} from "./settings-pages";
import {
  SETTINGS_SEARCH_COPY,
  type SettingMatch,
  type SettingsPageId,
} from "./settings-search";

/**
 * What Find lists, built from the channel list and one `/v1/search` payload,
 * for web's search dialog and the phone's bar, which read it
 * through `useFind`. Pure, so the ranking, the per-group caps and every date
 * hint are testable without rendering either. Each result names what it is (`target`); where that opens is the
 * client's own routing.
 *
 * **Group order is Channels, Settings, Members, Messages, Events, Backwork,
 * Documents.** Documents (cutover 3C4, #7296) is the new look's: it is
 * matched on the device over the library Resources already read
 * (`searchResources`), so only a client that passes `documents` lists it.
 * Channels, Members and Messages, in that order, are the board's ranking
 * (`1d` pins 2-4): channels are where a member goes most, and they come from
 * the channel list the member can already read, because `/v1/search` has no
 * channel source. Settings (2026-11-19) is the settings search's list, so
 * "dues" or "quiet hours" finds the setting from anywhere; it sits after
 * Channels as the other group matched on the device, ahead of the server's. Events and Backwork were left
 * out of the old top-bar dropdown to keep it small; the dialog has the room,
 * and leaving them out meant a backwork title search answered "No matches."
 * while the file existed (2026-11-05).
 *
 * **Every dated thing carries its date** (Paul, 2026-11-05): a message its
 * sent day, an event its start, a backwork file its term and the day it was
 * added. Channels and members are places and people, so they carry their
 * category and email instead.
 */

export type FindGroup =
  | "Channels"
  | "Settings"
  | "Members"
  | "Messages"
  | "Events"
  | "Backwork"
  | "Documents";

/** `"All"`, or one group to narrow the list to. */
export type FindFilter = "All" | FindGroup;

/** The thing a result is, for the client to open in its own way. */
type FindTarget =
  | { type: "channel"; channelId: string | null }
  | { type: "message"; channelId: string | null; messageId: string | null }
  | { type: "member"; userId: string | null }
  | { type: "event"; eventId: string | null }
  | { type: "backwork"; entryId: string | null }
  /** A file, and the place it is filed in (null at the top) to open. */
  | { type: "document"; documentId: string; placeKey: string | null }
  | { type: "setting"; settingId: string }
  /** A page of settings, by its name. */
  | { type: "settingsPage"; page: SettingsPageId }
  /** What's new, or Terms and privacy: a row beside the phone's settings. */
  | { type: "settingsLink"; link: SettingsLink };

export type FindResult = {
  id: string;
  group: FindGroup;
  label: string;
  hint?: string;
  target: FindTarget;
};

/** A settings result, as the client found it. */
export type FindSetting = Omit<FindResult, "group">;

/** One setting a search matched, as a result. */
export function settingFound(match: SettingMatch): FindSetting {
  return {
    id: `setting-${match.entry.id}`,
    label: match.entry.label,
    hint: match.hint,
    target: { type: "setting", settingId: match.entry.id },
  };
}

/**
 * What a settings search finds (`findSettings`) as one list, for the phone's
 * one search: the pages, then What's new and Terms and privacy, then the
 * settings. Weak finds stay, last, since nothing beside this search lists
 * them: "account" finds Delete account too.
 */
export function settingsToFind(
  query: string,
  ctx: SettingsPagesContext,
): FindSetting[] {
  const { pages, matches, links } = findSettings(
    query,
    ctx,
    SETTINGS_PHONE_LINKS,
    0,
  );
  return [
    ...pages.map((page) => ({
      id: `settings-page-${page.id}`,
      label: settingsPageTitle(page, ctx),
      target: { type: "settingsPage" as const, page: page.id },
    })),
    ...links.map((link) => ({
      id: `settings-link-${link.id}`,
      label: link.title,
      target: { type: "settingsLink" as const, link },
    })),
    // One only the web changes says so, as the phone's Settings lists do. A
    // built page opens here whatever today's phone screen had (`SettingRow`'s
    // rule), so its new entries never say "web".
    ...matches.map((match) =>
      settingFound(
        match.opensHere || isSettingsPageBuilt(match.entry.home.page)
          ? match
          : { ...match, hint: SETTINGS_SEARCH_COPY.onWeb },
      ),
    ),
  ];
}

function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

type ChannelRow = {
  id?: string;
  name?: string | null;
  type?: string;
  hidden?: boolean;
  /** The category's name, the row's hint. */
  category?: string | null;
};

type MemberRow = {
  user_id?: string;
  display_name?: string | null;
  email?: string | null;
};

type MessageRow = {
  id?: string;
  content?: string | null;
  channel_id?: string | null;
  created_at?: string | null;
};

type EventRow = {
  id?: string;
  name?: string | null;
  start_time?: string | null;
};

type BackworkRow = {
  id?: string;
  title?: string | null;
  department_id?: string | null;
  course_number?: string | null;
  semester?: string | null;
  year?: number | null;
  created_at?: string | null;
};

type DepartmentRow = { id?: string; code?: string | null };

/** A Resources search result (`searchResources`), as Find lists it. */
type FindDocumentRow = {
  doc: { id: string; title: string };
  kind: FileKind;
  where: string | null;
  placeKey: string | null;
  changedAt: string;
};

/** Per-group cap under "All". The list is a shortlist, not a results page. */
const ALL_GROUP_LIMIT = 5;
/**
 * Cap once narrowed to one group. The server returns at most 10 per source
 * (`SEARCH_LIMIT` in `search.service.ts`), so this shows all of them; channels
 * are matched here and are capped the same way.
 */
const SINGLE_GROUP_LIMIT = 10;

const MESSAGE_PREVIEW_CHARS = 120;

/**
 * The first {@link MESSAGE_PREVIEW_CHARS} code points. `String#slice` counts
 * UTF-16 units, so it could split an emoji's surrogate pair and leave a
 * replacement glyph at the end of the row.
 */
function preview(raw: string): string {
  // A mentioned record reads "a task", "an event" or "a document", never
  // its address or name (#6485, #6843).
  const content = plainRecordMentions(raw);
  if (content.length <= MESSAGE_PREVIEW_CHARS) return content;
  return Array.from(content).slice(0, MESSAGE_PREVIEW_CHARS).join("");
}

function joinHint(parts: Array<string | null | undefined>): string | undefined {
  const kept = parts.filter((p): p is string => !!p && p.trim() !== "");
  return kept.length > 0 ? kept.join(" · ") : undefined;
}

/** `"COGS 101 · Fall 2025 · added Sep 14"`, each part only when known. */
function backworkHint(
  row: BackworkRow,
  departmentCodes: Map<string, string>,
  now: Date = new Date(),
): string | undefined {
  const code = row.department_id
    ? departmentCodes.get(row.department_id)
    : undefined;
  // Through the course line's own rule, so a number stored with its code
  // typed in again doesn't read twice here either (#5580).
  const course = backworkCourseCode(code, row.course_number);
  const term =
    [row.semester, row.year != null ? String(row.year) : null]
      .filter(Boolean)
      .join(" ") || null;
  const added = formatDay(row.created_at, now);
  return joinHint([course, term, added ? `added ${added}` : null]);
}

export type FindInput = {
  query: string;
  filter: FindFilter;
  channels: unknown;
  payload: unknown;
  departments?: unknown;
  /** Groups the chapter has switched off (a module gate), never listed. */
  hiddenGroups?: ReadonlySet<FindGroup>;
  /**
   * The settings that match, already filtered to what the viewer can change
   * (`settingFound`, and on the phone `settingsToFind`); the client asks,
   * since only it knows its platform, grants and AI.
   */
  settings?: readonly FindSetting[];
  /**
   * The files that match, newest change first (`searchResources` over the
   * library the client already read). Left out, no Documents group.
   */
  documents?: readonly FindDocumentRow[];
  now?: Date;
};

export function buildFindResults({
  query,
  filter,
  channels,
  payload,
  departments,
  hiddenGroups,
  settings,
  documents,
  now = new Date(),
}: FindInput): FindResult[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return [];
  const limit = filter === "All" ? ALL_GROUP_LIMIT : SINGLE_GROUP_LIMIT;
  const wants = (group: FindGroup) =>
    !hiddenGroups?.has(group) && (filter === "All" || filter === group);

  const bag =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  const channelRows = asArray<ChannelRow>(channels);
  const out: FindResult[] = [];

  // Channels rank as Jump to a channel ranks them (#6053): a name that starts
  // with the words first, then a word inside it, then anywhere. A direct
  // message's stored name is not what its row shows, so it never matches.
  if (wants("Channels")) {
    const named = jumpableChannels(
      channelRows.flatMap((row) =>
        row.id && row.name
          ? [
              {
                id: row.id,
                name: row.name,
                type: row.type ?? "PUBLIC",
                hidden: row.hidden,
                category: row.category,
              },
            ]
          : [],
      ),
    );
    for (const row of rankChannelMatches(named, needle, limit)) {
      out.push({
        id: `channel-${row.id}`,
        group: "Channels",
        label: row.name,
        hint: row.category ?? undefined,
        target: { type: "channel", channelId: row.id },
      });
    }
  }

  /*
    Settings sit after Channels: both are places, matched here with no wait
    for the server, and a member typing "notifications" or "dues" is after
    the setting, not a message that says the word.
  */
  if (wants("Settings")) {
    for (const found of (settings ?? []).slice(0, limit)) {
      out.push({ ...found, group: "Settings" });
    }
  }

  if (wants("Members")) {
    for (const row of asArray<MemberRow>(bag.members).slice(0, limit)) {
      out.push({
        id: `member-${row.user_id ?? row.display_name ?? out.length}`,
        group: "Members",
        label: memberLabel(row.display_name, row.user_id),
        hint: writableEmail(row.email) ?? undefined,
        target: { type: "member", userId: row.user_id ?? null },
      });
    }
  }

  if (wants("Messages")) {
    // Resolve the channel name rather than showing a member a raw UUID.
    const channelNames = new Map(
      channelRows.map((c) => [c.id, c.name ?? null]),
    );
    for (const row of asArray<MessageRow>(bag.messages).slice(0, limit)) {
      const channelName = row.channel_id
        ? channelNames.get(row.channel_id)
        : undefined;
      const content = row.content?.trim();
      out.push({
        id: `message-${row.id ?? out.length}`,
        group: "Messages",
        label: content ? preview(content) : "Message with no text",
        hint: joinHint([
          channelName ? `#${channelName}` : null,
          formatDay(row.created_at, now),
        ]),
        target: {
          type: "message",
          channelId: row.channel_id ?? null,
          messageId: row.id ?? null,
        },
      });
    }
  }

  if (wants("Events")) {
    for (const row of asArray<EventRow>(bag.events).slice(0, limit)) {
      out.push({
        id: `event-${row.id ?? out.length}`,
        group: "Events",
        label: row.name?.trim() || "Untitled event",
        hint: formatDayTime(row.start_time, now) ?? undefined,
        target: { type: "event", eventId: row.id ?? null },
      });
    }
  }

  if (wants("Backwork")) {
    const codes = new Map<string, string>();
    for (const d of asArray<DepartmentRow>(departments)) {
      if (d.id && d.code) codes.set(d.id, d.code);
    }
    for (const row of asArray<BackworkRow>(bag.backwork).slice(0, limit)) {
      out.push({
        id: `backwork-${row.id ?? out.length}`,
        group: "Backwork",
        label: row.title?.trim() || "Untitled file",
        hint: backworkHint(row, codes, now),
        target: { type: "backwork", entryId: row.id ?? null },
      });
    }
  }

  if (wants("Documents")) {
    for (const row of (documents ?? []).slice(0, limit)) {
      out.push({
        id: `document-${row.doc.id}`,
        group: "Documents",
        label: row.doc.title.trim() || "Untitled file",
        // What it is, where it lives and when it changed, because titles
        // like BUDGET repeat (R4Search).
        hint: joinHint([
          FILE_KIND_WORD[row.kind],
          row.where,
          formatChangedDay(row.changedAt, now),
        ]),
        target: {
          type: "document",
          documentId: row.doc.id,
          placeKey: row.placeKey,
        },
      });
    }
  }

  return out;
}
