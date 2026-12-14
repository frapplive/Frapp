import {
  ALWAYS_FORMAL_DESCRIPTION,
  ALWAYS_FORMAL_LABEL,
  channelDensityChoices,
  type ChatDensity,
} from "@repo/chat-core/density";
import {
  CHAT_BACKGROUND_LABELS,
  CHAT_BACKGROUND_PHOTO_NOTE,
  seasonalChapterDefault,
  type ChatBackgroundKey,
} from "@repo/validation";
import { CHAPTER_BACKGROUND_OPTIONS } from "./chapter-profile-model";

/**
 * How a channel looks, in its details on both apps (#7590 part 5): Display,
 * this device's density for the channel (and Always formal for whoever may
 * set it), and Background, the channel's own background for whoever manages
 * channels. Today's chat keeps both in the channel's menu (#3787, #4031),
 * with these words; the new look keeps them with the channel's other
 * settings, in its details pane on web and its details screen on the phone.
 */
export const CHANNEL_LOOK_WORDS = {
  display: "Display",
  /** Under Display: the pick is this device's, like the default it overrides. */
  displayHere: {
    web: "Applies to this channel on this browser.",
    phone: "Applies to this channel on this phone.",
  },
  /** The lock's hover word in an Always-formal channel: its name, not the rule. */
  displayLocked: ALWAYS_FORMAL_LABEL,
  alwaysFormal: ALWAYS_FORMAL_LABEL,
  alwaysFormalLine: ALWAYS_FORMAL_DESCRIPTION,
  alwaysFormalFailed: "Couldn't change Always formal. Try again in a moment.",
  background: "Background",
  backgroundLine: CHAT_BACKGROUND_PHOTO_NOTE,
  chapterDefault: "Chapter default",
} as const;

/** The Display picker's row for following the member's own default. */
const FOLLOW_DEFAULT_VALUE = "default";

/**
 * The Display picker: the member's default first ("Your default (Cozy)"),
 * then each density "here", and what a pick saves (`null` follows the
 * default). In an Always-formal channel nothing applies, so it is shown but
 * can't be picked, and says why.
 */
export function channelDisplayPicker({
  fallback,
  override,
  locked,
  here,
}: {
  /** The member's own default density on this device. */
  fallback: ChatDensity;
  /** The channel's own pick on this device, or `null`. */
  override: ChatDensity | null;
  locked: boolean;
  here: keyof typeof CHANNEL_LOOK_WORDS.displayHere;
}) {
  return {
    value: locked ? null : (override ?? FOLLOW_DEFAULT_VALUE),
    options: channelDensityChoices(fallback).map((choice) => ({
      value: choice.value ?? FOLLOW_DEFAULT_VALUE,
      label: choice.label,
    })),
    disabled: locked,
    meta: locked
      ? CHANNEL_LOOK_WORDS.displayLocked
      : CHANNEL_LOOK_WORDS.displayHere[here],
    saved: (value: string): ChatDensity | null =>
      value === FOLLOW_DEFAULT_VALUE ? null : (value as ChatDensity),
  };
}

/** The Background picker's row for following the chapter default. */
const CHAPTER_DEFAULT_VALUE = "chapter-default";

/**
 * The Background picker: Chapter default first, named for what it draws now
 * (season and Hanukkah applied, as the conversation draws it), then each
 * built-in and Photo, as Chat background's own list. `value` is `null`
 * until the channel's read arrives; a pick saves its key, or `null` to
 * follow the chapter default.
 */
export function channelBackgroundPicker({
  channel,
  chapterDefault,
  now,
}: {
  /** `useChatBackground`'s answer for the channel. */
  channel: { source: string; background: string } | undefined;
  /** `useChapterChatBackground`'s answer. */
  chapterDefault:
    { background: ChatBackgroundKey; holiday_season?: boolean } | undefined;
  now: Date;
}) {
  // Hanukkah's blue is chapter Holiday on its dates, and reads as Holiday.
  const drawn = seasonalChapterDefault(chapterDefault, now);
  const following = drawn === "hanukkah" ? "holiday" : drawn;
  return {
    value: channel
      ? channel.source === "channel"
        ? channel.background
        : CHAPTER_DEFAULT_VALUE
      : null,
    options: [
      {
        value: CHAPTER_DEFAULT_VALUE,
        label: following
          ? `${CHANNEL_LOOK_WORDS.chapterDefault} (${CHAT_BACKGROUND_LABELS[following]})`
          : CHANNEL_LOOK_WORDS.chapterDefault,
      },
      ...CHAPTER_BACKGROUND_OPTIONS.map((option) => ({
        value: option.value as string,
        label: option.title,
      })),
    ],
    saved: (value: string): ChatBackgroundKey | null =>
      value === CHAPTER_DEFAULT_VALUE ? null : (value as ChatBackgroundKey),
  };
}
