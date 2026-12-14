import { useMemo } from "react";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  CHANNEL_SETTINGS_COPY,
  CHAT_NOTIFICATION_LEVELS,
  END_MUTE_LABEL,
  SIDE_PANE_WORDS,
  builtInChannelDefault,
  sameChannelAccessList,
  standardLevelLabel,
  type ChatNotificationLevel,
} from "@repo/validation";
import {
  compareChannelAccessKinds,
  selectChannelAccessOptions,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "./channel-access";
import { IN_NO_CATEGORY } from "./chapter-channels";
import { useHeldRowSaves } from "./held-row-saves";
import {
  useChannelAccessNamesQuery,
  useChannelAccessOptions,
  useUpdateChannel,
} from "./use-chat";

/**
 * A channel's Details, changed in place (#7833; Paul, 2026-12-13: "the
 * channel details you should be able to edit it", Discord-style). The web
 * pane and the phone screen read and save through this, so the two can't
 * drift (#7060).
 *
 * Every change saves the moment it's made and offers Undo (Paul's pick,
 * 12-13: "Save at once, with Undo"), so a slip costs one press. The toast is
 * each app's own; this hook hands it the line and the Undo to show.
 */

/** The channel fields Details changes, by their `PATCH /v1/channels/{id}` names. */
export interface ChannelEditValues {
  name: string;
  description: string | null;
  category_id: string | null;
  who_can_see: string[] | null;
  who_can_post: string[] | null;
  default_notification_level: ChatNotificationLevel | null;
  is_default: boolean;
  activity_excluded: boolean;
}

export type ChannelEditField = keyof ChannelEditValues;

/** The channel row, as far as Details reads it. */
export interface EditableChannel {
  id: string;
  name: string;
  description?: string | null;
  category_id?: string | null;
  who_can_see?: readonly string[] | null;
  who_can_post?: readonly string[] | null;
  default_notification_level?: ChatNotificationLevel | null;
  is_default?: boolean | null;
  activity_excluded?: boolean | null;
}

/** What a toast is handed: the line, and at most one action. */
export interface ChannelEditNotice {
  line: string;
  action?: { label: string; onAction: () => void };
}

/** The words Details uses when it changes a channel. */
export const CHANNEL_EDIT_WORDS = {
  /** After a change lands: "Name changed", "Who can see changed". */
  changed: (what: string) => `${what} changed`,
  undo: "Undo",
  undone: "Change undone",
  failed: CHANNEL_SETTINGS_COPY.saveFailed,
  nameRequired: CHANNEL_SETTINGS_COPY.nameRequired,
  /** The + beside a list's pills. */
  addTo: (question: ChannelAccessQuestion) =>
    question === "see" ? "Add who can see" : "Add who can post",
  /** A pill's X: "Remove Rush chairs". */
  remove: (name: string) => `Remove ${name}`,
  /** The picker's search field. */
  findRole: "Find a tier, role or pledge class",
  /** The picker's first row, which opens the list up again. */
  openToEveryone: {
    see: "Open to everyone",
    post: "Everyone who can see it",
  } satisfies Record<ChannelAccessQuestion, string>,
  noMatch: "Nothing matches.",
  /** A list naming something this member's read doesn't (a removed role). */
  unknownRole: "Another role",
  /** The fields that are new to Details, each with its row's name. */
  descriptionPlaceholder: "What it's for",
  defaultNotifications: CHANNEL_SETTINGS_COPY.defaultNotifications,
  defaultChannel: CHANNEL_SETTINGS_COPY.defaultChannel,
  leaveOutOfActivity: CHANNEL_SETTINGS_COPY.leaveOutOfActivity,
  keepPhotoAlbum: CHANNEL_SETTINGS_COPY.keepPhotoAlbum,
  pinnedMessages: CHANNEL_SETTINGS_COPY.pinnedMessages,
  /** The editor's last group, above Delete. */
  settings: "Settings",
  /** A running mute, beside its end: "Muted until 3:40 PM · Unmute". */
  unmute: "Unmute",
  /** What the Notifications pill says while a mute runs. */
  muted: "Muted for now",
  /** Mute for a while's pill while no mute runs (#7899 row 5). */
  notMuted: "Off",
  /** A Reports row's count, in this channel (#7899 row 14). */
  reports: CHANNEL_SETTINGS_COPY.reports,
} as const;

/** Each field's name in its toast line. */
const FIELD_WORDS: Record<ChannelEditField, string> = {
  name: CHANNEL_SETTINGS_COPY.name,
  description: CHANNEL_SETTINGS_COPY.description,
  category_id: CHANNEL_SETTINGS_COPY.category,
  who_can_see: CHANNEL_SETTINGS_COPY.whoCanSee,
  who_can_post: CHANNEL_SETTINGS_COPY.whoCanPost,
  default_notification_level: CHANNEL_SETTINGS_COPY.defaultNotifications,
  is_default: CHANNEL_SETTINGS_COPY.defaultChannel,
  activity_excluded: CHANNEL_SETTINGS_COPY.leaveOutOfActivity,
};

function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b))
    return sameChannelAccessList(
      (a as string[] | null) ?? null,
      (b as string[] | null) ?? null,
    );
  return (a ?? null) === (b ?? null);
}

/** The values Details shows, read off the channel row. */
export function channelEditValues(channel: EditableChannel): ChannelEditValues {
  return {
    name: channel.name,
    description: channel.description ?? null,
    category_id: channel.category_id ?? null,
    who_can_see: channel.who_can_see ? [...channel.who_can_see] : null,
    who_can_post: channel.who_can_post ? [...channel.who_can_post] : null,
    default_notification_level: channel.default_notification_level ?? null,
    is_default: channel.is_default === true,
    activity_excluded: channel.activity_excluded === true,
  };
}

/**
 * Change a channel from its Details. `notify` is the app's toast.
 *
 * `change(field, value)` saves one field at once and offers Undo, which puts
 * back what the row showed just before. A typed field (name, description)
 * calls it on Enter or when it loses focus, not per keystroke.
 */
export function useChannelDetailsEdit(
  channel: EditableChannel,
  notify: (notice: ChannelEditNotice) => void,
) {
  const update = useUpdateChannel();
  const live = channelEditValues(channel);
  const rows = useHeldRowSaves(live as unknown as Record<string, unknown>);

  async function send<K extends ChannelEditField>(
    field: K,
    value: ChannelEditValues[K],
    quiet = false,
  ): Promise<boolean> {
    const error = await rows.save({ [field]: value }, () =>
      update.mutateAsync({
        id: channel.id,
        body: { [field]: value } as Parameters<
          typeof update.mutateAsync
        >[0]["body"],
      }),
    );
    if (error && !quiet) notify({ line: CHANNEL_EDIT_WORDS.failed });
    return !error;
  }

  function shown<K extends ChannelEditField>(field: K): ChannelEditValues[K] {
    return rows.shown<ChannelEditValues[K]>(field);
  }

  /**
   * `quiet` leaves a failure for the caller to say: a typed field says it
   * under itself. `undo: false` offers no Undo, for a change the server
   * won't take back (a private channel's who can post, cleared, #7899).
   */
  async function change<K extends ChannelEditField>(
    field: K,
    value: ChannelEditValues[K],
    { quiet = false, undo = true }: { quiet?: boolean; undo?: boolean } = {},
  ): Promise<boolean> {
    const before = shown(field);
    if (sameValue(before, value)) return true;
    if (field === "name" && !(value as string).trim()) {
      if (!quiet) notify({ line: CHANNEL_EDIT_WORDS.nameRequired });
      return false;
    }
    // A description never set stays unset when it's left blank: a blank
    // one is a deliberate clear, which the default-description backfill
    // reads as such (#4542).
    if (field === "description" && before === null && value === "") return true;
    const saved = await send(field, value, quiet);
    if (saved && !undo) {
      notify({ line: CHANNEL_EDIT_WORDS.changed(FIELD_WORDS[field]) });
    } else if (saved) {
      notify({
        line: CHANNEL_EDIT_WORDS.changed(FIELD_WORDS[field]),
        action: {
          label: CHANNEL_EDIT_WORDS.undo,
          onAction: () => {
            void send(field, before).then((undone) => {
              if (undone) notify({ line: CHANNEL_EDIT_WORDS.undone });
            });
          },
        },
      });
    }
    return saved;
  }

  /**
   * Put the channel back on its category's who can see and post (#7899 row
   * 9; today's "Match {category}", `match_category_access`), with Undo,
   * which puts back the two lists it showed just before.
   */
  async function matchCategory(category: {
    who_can_see?: readonly string[] | null;
    who_can_post?: readonly string[] | null;
  }): Promise<boolean> {
    const before = {
      who_can_see: shown("who_can_see"),
      who_can_post: shown("who_can_post"),
    };
    const error = await rows.save(
      {
        who_can_see: category.who_can_see ? [...category.who_can_see] : null,
        who_can_post: category.who_can_post ? [...category.who_can_post] : null,
      },
      () =>
        update.mutateAsync({
          id: channel.id,
          body: { match_category_access: true },
        }),
    );
    if (error) {
      notify({ line: CHANNEL_EDIT_WORDS.failed });
      return false;
    }
    notify({
      line: CHANNEL_EDIT_WORDS.changed(CHANNEL_SETTINGS_COPY.access),
      action: {
        label: CHANNEL_EDIT_WORDS.undo,
        onAction: () => {
          void rows
            .save(before, () =>
              update.mutateAsync({ id: channel.id, body: before }),
            )
            .then((undoError) => {
              notify({
                line: undoError
                  ? CHANNEL_EDIT_WORDS.failed
                  : CHANNEL_EDIT_WORDS.undone,
              });
            });
        },
      },
    });
    return true;
  }

  return { shown, change, matchCategory, busy: rows.busy };
}

/** Mute for a while's row for ending a running mute. */
const END_MUTE_VALUE = "end";

/**
 * Details' Mute for a while picker (#7899 row 5), on both apps: the lengths
 * a mute can run, and Unmute now while one runs, whose end the pill says
 * ("Muted until 3:40 PM"). Not drawn where the server reports no mutes.
 */
export function channelMutePicker(state: {
  mutedLabel: string | null;
  muteLengths: readonly { key: string; label: string; ms: number }[];
}) {
  const lengths = state.muteLengths.map((length) => ({
    value: length.key,
    label: length.label,
  }));
  return {
    shown: state.muteLengths.length > 0,
    value: null,
    placeholder: state.mutedLabel ?? CHANNEL_EDIT_WORDS.notMuted,
    options: state.mutedLabel
      ? [{ value: END_MUTE_VALUE, label: END_MUTE_LABEL }, ...lengths]
      : lengths,
    /** What a pick does: a length in ms, or `"end"`. */
    picked: (value: string): number | "end" | null =>
      value === END_MUTE_VALUE
        ? "end"
        : (state.muteLengths.find((length) => length.key === value)?.ms ??
          null),
  };
}

/** One thing a list names, as a pill: its name and its role's colour. */
export interface ChannelAccessPill {
  entry: string;
  name: string;
  kind: string;
  /** The stored colour; each app paints it through `roleColorOrNull`. */
  color: string | null;
}

/**
 * The pills a list draws, in its own order. `null` (everyone) draws none: a
 * row says "Open to everyone" in words instead.
 */
export function channelAccessPills(
  list: readonly string[] | null | undefined,
  options: readonly ChannelAccessOption[],
): ChannelAccessPill[] {
  if (list == null) return [];
  const byEntry = new Map(options.map((option) => [option.entry, option]));
  return list.map((entry) => {
    const option = byEntry.get(entry);
    return option
      ? {
          entry,
          name: option.name,
          kind: option.kind,
          color: option.color,
        }
      : {
          entry,
          name: CHANNEL_EDIT_WORDS.unknownRole,
          kind: entry.split(":")[0] ?? "role",
          color: null,
        };
  });
}

/**
 * `GET /v1/channels/{id}/access-names` read as access options, for a
 * member's read-only pills (Paul, 12-13: everyone sees which roles can see
 * and post; only `channels:manage` changes them). It names exactly what the
 * channel's lists hold, an empty role or pledge class included, with each
 * one's colour, and any reader of the channel may ask.
 */
export function accessNamesAsOptions(data: unknown): ChannelAccessOption[] {
  if (!Array.isArray(data)) return [];
  return data.flatMap((row): ChannelAccessOption[] => {
    if (!row || typeof row !== "object") return [];
    const { entry, kind, name, color } = row as Record<string, unknown>;
    if (
      typeof entry !== "string" ||
      typeof kind !== "string" ||
      typeof name !== "string"
    )
      return [];
    return [
      {
        entry,
        kind,
        id: entry.slice(entry.indexOf(":") + 1),
        name,
        color: typeof color === "string" ? color : null,
        tier_id: null,
        user_ids: [],
      },
    ];
  });
}

/**
 * The names and colours a channel's lists are drawn with: the officer's
 * full access options, else the channel's own access names, which any
 * reader of it may ask for. Read only when the channel has a list to draw.
 */
export function useChannelAccessNames(
  channelId: string,
  canManage: boolean,
  needed: boolean,
) {
  const officer = useChannelAccessOptions(canManage && needed);
  const member = useChannelAccessNamesQuery(channelId, needed && !canManage);
  const memberData = needed && !canManage ? member.data : undefined;
  const options = useMemo(
    () =>
      canManage
        ? selectChannelAccessOptions(officer.data)
        : accessNamesAsOptions(memberData),
    [canManage, officer.data, memberData],
  );
  return { options, known: options.length > 0 };
}

/**
 * What the + beside a list offers: every option it doesn't hold yet,
 * tiers first, then roles, then pledge classes, each kind A to Z, filtered
 * by `query` (any word of the name). Hidden options never show.
 */
export function channelAccessChoices(
  list: readonly string[] | null,
  options: readonly ChannelAccessOption[],
  query = "",
): ChannelAccessOption[] {
  const held = new Set(list ?? []);
  const needle = query.trim().toLowerCase();
  return options
    .filter((option) => !option.hidden && !held.has(option.entry))
    .filter((option) => !needle || option.name.toLowerCase().includes(needle))
    .sort(
      (a, b) =>
        compareChannelAccessKinds(a.kind, b.kind) ||
        a.name.localeCompare(b.name),
    );
}

/**
 * A list with one more entry: "everyone" (`null`) becomes a list of that one,
 * so adding the first role protects the channel.
 */
export function withAccessEntry(
  list: readonly string[] | null,
  entry: string,
): string[] {
  return list?.includes(entry) ? [...list] : [...(list ?? []), entry];
}

/**
 * A list with one entry taken off. The last one can't be taken off (the API
 * refuses an empty list): Open to everyone, the picker's first row, is how a
 * list opens up again.
 */
export function withoutAccessEntry(
  list: readonly string[],
  entry: string,
): string[] {
  return list.filter((value) => value !== entry);
}

/** The Category picker's row for no category: `IN_NO_CATEGORY`, as New channel's. */
const NO_CATEGORY_VALUE = IN_NO_CATEGORY;
/** The Default notifications picker's row for the built-in level. */
const STANDARD_LEVEL_VALUE = "standard";

/**
 * Details' Category picker (#7833): None, then each category, and what a
 * pick saves (`null` for None). Shared so both apps read one sentinel.
 */
export function channelCategoryPicker(
  categories: readonly { id: string; name: string }[],
  current: string | null,
) {
  return {
    value: current ?? NO_CATEGORY_VALUE,
    options: [
      { value: NO_CATEGORY_VALUE, label: SIDE_PANE_WORDS.noCategory },
      ...categories.map((each) => ({ value: each.id, label: each.name })),
    ],
    saved: (value: string): string | null =>
      value === NO_CATEGORY_VALUE ? null : value,
  };
}

/**
 * Details' Default notifications picker (#7833): the built-in level by its
 * name ("Standard: Every message"), then each level, and what a pick saves
 * (`null` for the built-in one).
 */
export function channelDefaultLevelPicker(
  channel: { name: string; type: string; is_read_only?: boolean | null },
  current: ChatNotificationLevel | null,
) {
  const builtIn = builtInChannelDefault({
    name: channel.name,
    type: channel.type,
    is_read_only: channel.is_read_only ?? null,
  });
  return {
    value: current ?? STANDARD_LEVEL_VALUE,
    options: [
      { value: STANDARD_LEVEL_VALUE, label: standardLevelLabel(builtIn) },
      ...CHAT_NOTIFICATION_LEVELS.map((each) => ({
        value: each as string,
        label: CHANNEL_DEFAULT_LEVEL_LABELS[each],
      })),
    ],
    saved: (value: string): ChatNotificationLevel | null =>
      value === STANDARD_LEVEL_VALUE ? null : (value as ChatNotificationLevel),
  };
}
