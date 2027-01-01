import { useMemo, useState } from "react";
import {
  CHANNEL_DEFAULT_LEVEL_LABELS,
  CHANNEL_SETTINGS_COPY,
  CHAT_NOTIFICATION_LEVELS,
  SIDE_PANE_WORDS,
  builtInChannelDefault,
  channelListEntry,
  displayNameOrNull,
  memberLabel,
  roleColorOrNull,
  sameChannelAccessList,
  standardLevelLabel,
  type ChatNotificationLevel,
  TOAST_UNDO_WORD,
} from "@repo/validation";
import {
  channelAccessKindHeading,
  compareChannelAccessKinds,
  selectChannelAccessOptions,
  type ChannelAccessOption,
  type ChannelAccessQuestion,
} from "./channel-access";
import { IN_NO_CATEGORY } from "./chapter-channels";
import { useWhoChoices, type WhoChoice } from "./event-who-choices";
import { onFirstTry } from "./first-try";
import { useClassWords } from "./use-class-words";
import { useHeldRowSaves } from "./held-row-saves";
import { TASK_WHO_FINDER_WORDS } from "./task-who-finder";
import {
  useChannelAccessNamesQuery,
  useChannelAccessOptions,
  useUpdateChannel,
} from "./use-chat";
import type { Notice } from "./use-failure-line";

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

/** The words Details uses when it changes a channel. */
export const CHANNEL_EDIT_WORDS = {
  /** After a change lands: "Name changed", "Who can see changed". */
  changed: (what: string) => `${what} changed`,
  undo: TOAST_UNDO_WORD,
  undone: "Change undone",
  failed: CHANNEL_SETTINGS_COPY.saveFailed,
  nameRequired: CHANNEL_SETTINGS_COPY.nameRequired,
  /** The + beside a list's pills. */
  addTo: (question: ChannelAccessQuestion) =>
    question === "see" ? "Add who can see" : "Add who can post",
  /** A pill's X: "Remove Rush chairs". */
  remove: (name: string) => `Remove ${name}`,
  /** The picker's first row, which opens the list up again. */
  openToEveryone: {
    see: "Open to everyone",
    post: "Everyone who can see it",
  } satisfies Record<ChannelAccessQuestion, string>,
  /** A list naming something this member's read doesn't (a removed role). */
  unknownRole: "Another role",
  /** Said once while a list's names are read. */
  accessLoading: (question: ChannelAccessQuestion) =>
    question === "see"
      ? "Loading who can see it"
      : "Loading who can post in it",
  categoryLoading: "Loading its category",
  /** Collapsed pill row overflow: "and 4 more". */
  moreCount: (count: number) => `and ${count} more`,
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
function channelEditValues(channel: EditableChannel): ChannelEditValues {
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
  notify: (notice: Notice) => void,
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
    if (error && !quiet)
      notify({ failed: true, line: CHANNEL_EDIT_WORDS.failed });
    return !error;
  }

  function shown<K extends ChannelEditField>(field: K): ChannelEditValues[K] {
    return rows.shown<ChannelEditValues[K]>(field);
  }

  /**
   * `quiet` leaves a failure for the caller to say: a typed field says it
   * under itself. `undo: false` offers no Undo, for a change the server
   * won't take back (a private channel's who can post, cleared, #7899).
   * `stored` is what a typed field knows is stored, where a save of its own
   * that just landed is newer than what this render shows.
   */
  async function change<K extends ChannelEditField>(
    field: K,
    value: ChannelEditValues[K],
    {
      quiet = false,
      undo = true,
      stored,
    }: { quiet?: boolean; undo?: boolean; stored?: ChannelEditValues[K] } = {},
  ): Promise<boolean> {
    const drawn = shown(field);
    const before =
      stored === undefined || stored === (drawn ?? "") ? drawn : stored;
    if (sameValue(before, value)) return true;
    if (field === "name" && !(value as string).trim()) {
      if (!quiet)
        notify({ failed: true, line: CHANNEL_EDIT_WORDS.nameRequired });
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
      notify({ failed: true, line: CHANNEL_EDIT_WORDS.failed });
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
                failed: undoError !== null,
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

/** Collapse a pill row once it exceeds 12 entries, showing 10 + "and N more". */
const CHANNEL_PILLS_COLLAPSE_OVER = 12;
const CHANNEL_PILLS_COLLAPSED_SHOW = 10;

/** One thing a list names, as a pill: its name, kind, and optional colour or userId. */
export interface ChannelAccessPill {
  entry: string;
  name: string;
  kind: string;
  /** The stored colour; each app paints it through `roleColorOrNull`. */
  color: string | null;
  /** Set when `kind === "user"`, so the pill can paint the member's `Face`. */
  userId?: string;
}

/**
 * The pills a list draws, sorted tiers → roles → pledge classes → people,
 * each kind A to Z. `null` (everyone) draws none: a row says "Open to
 * everyone" in words instead.
 */
export function channelAccessPills(
  list: readonly string[] | null | undefined,
  options: readonly ChannelAccessOption[],
  people?: ReadonlyMap<string, string> | Readonly<Record<string, string>>,
  selfUserId?: string | null,
): ChannelAccessPill[] {
  if (list == null) return [];
  const byEntry = new Map(options.map((option) => [option.entry, option]));
  const lookupPerson = (userId: string): string | undefined => {
    if (!people) return undefined;
    if (people instanceof Map) return people.get(userId);
    return (people as Readonly<Record<string, string>>)[userId];
  };
  return list
    .map((entry): ChannelAccessPill => {
      if (entry.startsWith("user:")) {
        const userId = entry.slice("user:".length);
        const option = byEntry.get(entry);
        const name =
          selfUserId && userId === selfUserId
            ? "You"
            : (displayNameOrNull(lookupPerson(userId)) ??
              displayNameOrNull(option?.name) ??
              memberLabel(null, userId));
        return {
          entry,
          name,
          kind: "user",
          color: null,
          userId,
        };
      }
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
    })
    .sort(
      (a, b) =>
        compareChannelAccessKinds(a.kind, b.kind) ||
        a.name.localeCompare(b.name),
    );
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
  return {
    options,
    known: options.length > 0,
    /** Out for the first time: the pills have no names to say yet. */
    coming: onFirstTry(canManage ? officer : member),
  };
}

/** Search/empty copy for a category access finder (no people offered). */
const CHANNEL_CATEGORY_FINDER_WORDS = {
  search: "Find a tier, role or class",
  none: TASK_WHO_FINDER_WORDS.none,
} as const;

/** The `who_can_see` / `who_can_post` entry a `WhoChoice` stands for. */
function channelChoiceEntry(choice: WhoChoice): string {
  return choice.kind === "person"
    ? channelListEntry("user", choice.id)
    : choice.id;
}

/**
 * The choices a channel (or category) access `WhoFinder` lists: non-hidden
 * tiers, roles, and pledge classes (each kind A–Z) with their reach, plus
 * chapter people from `useWhoChoices` (preserving its ordering and looks)
 * when `allowPeople` is true. `classTerm` heads the classes in the chapter's
 * own word.
 */
export function channelWhoChoices(
  options: readonly ChannelAccessOption[],
  people: readonly WhoChoice[] = [],
  {
    allowPeople = true,
    classTerm,
  }: { allowPeople?: boolean; classTerm?: string } = {},
): WhoChoice[] {
  const sets: WhoChoice[] = options
    .filter((option) => !option.hidden)
    .sort(
      (a, b) =>
        compareChannelAccessKinds(a.kind, b.kind) ||
        a.name.localeCompare(b.name),
    )
    .map((option) => ({
      kind: "role",
      id: option.entry,
      name: option.name,
      detail:
        option.kind === "tier"
          ? TASK_WHO_FINDER_WORDS.tier(option.user_ids.length)
          : TASK_WHO_FINDER_WORDS.count(option.user_ids.length),
      section: channelAccessKindHeading(option.kind, classTerm),
      mark:
        option.kind === "tier"
          ? "tier"
          : option.kind === "group"
            ? "group"
            : "role",
      color: roleColorOrNull(option.color),
    }));
  if (!allowPeople) return sets;
  const members: WhoChoice[] = people
    .filter((choice): choice is Extract<WhoChoice, { kind: "person" }> => {
      return choice.kind === "person";
    })
    .map((person) => ({
      ...person,
      section: channelAccessKindHeading("user"),
    }));
  return [...sets, ...members];
}

/**
 * Toggle one `WhoChoice` on a channel access list through `withAccessEntry`
 * and `withoutAccessEntry`. `null` (everyone) becomes a list of that one
 * entry; unticking the last remaining entry is refused and returns `list`
 * unchanged (Open to everyone opens the list back up).
 */
export function toggleChannelAccessChoice(
  list: readonly string[] | null,
  choice: WhoChoice,
): readonly string[] {
  const entry = channelChoiceEntry(choice);
  if (list !== null && list.includes(entry)) {
    if (list.length <= 1) return list;
    return withoutAccessEntry(list, entry);
  }
  return withAccessEntry(list, entry);
}

/**
 * Shared finder and pill-folding state for channel and category `RolePills`
 * on web and phone (#8451): reads chapter people through `useWhoChoices`
 * (preserving its ordering, loading, failed, and retry states), builds the
 * everyone row and tick handler, and folds pill rows past 12 to 10.
 */
export function useChannelAccessFinder(
  list: readonly string[] | null,
  options: readonly ChannelAccessOption[],
  {
    question,
    allowPeople = true,
    onChange,
    disabled = false,
  }: {
    question: ChannelAccessQuestion;
    allowPeople?: boolean;
    onChange?: (next: string[] | null) => void;
    disabled?: boolean;
  },
) {
  const [expanded, setExpanded] = useState(false);
  const { classTerm } = useClassWords();
  const who = useWhoChoices({
    roles: false,
    enabled: allowPeople && Boolean(onChange),
  });
  const choices = useMemo(
    () => channelWhoChoices(options, who.choices, { allowPeople, classTerm }),
    [options, who.choices, allowPeople, classTerm],
  );
  const picked = (choice: WhoChoice) =>
    list !== null && list.includes(channelChoiceEntry(choice));
  const toggle = (choice: WhoChoice) => {
    if (disabled || !onChange) return;
    const next = toggleChannelAccessChoice(list, choice);
    if (next === list) return;
    onChange([...next]);
  };
  const everyone = {
    label: CHANNEL_EDIT_WORDS.openToEveryone[question],
    on: list === null,
    onToggle: (on: boolean) => {
      if (disabled || !onChange) return;
      if (on && list !== null) onChange(null);
    },
  };
  const fold = <T>(pills: readonly T[]) => {
    const collapses = pills.length > CHANNEL_PILLS_COLLAPSE_OVER && !expanded;
    const shown = collapses
      ? pills.slice(0, CHANNEL_PILLS_COLLAPSED_SHOW)
      : pills;
    return {
      shown,
      hiddenCount: pills.length - shown.length,
      expand: () => setExpanded(true),
    };
  };
  return {
    choices,
    loading: allowPeople ? who.loading : false,
    words: allowPeople ? TASK_WHO_FINDER_WORDS : CHANNEL_CATEGORY_FINDER_WORDS,
    picked,
    toggle,
    everyone,
    fold,
  };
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
