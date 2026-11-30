/**
 * The member profile's `⋯` menu (s13): what a viewer reaches for only
 * now and then, kept off the profile's face (Paul, 2026-11-11: nobody opens a
 * profile to remove someone, and web drew Remove member as a big red button
 * on his own profile). Edit name and graduation year where the API says this
 * viewer may fix them (`viewer_can_edit_profile`, #4367), Block or Unblock
 * for another member, and Remove from chapter where the API says this viewer
 * may (`viewer_can_remove`), Time out or Lift timeout where it says
 * `viewer_can_timeout` (#6006), and Unmute in #channel for each channel
 * they're muted in where it says `viewer_can_mute` (#6334). Never on your own profile: the sheet offers none
 * of them there, so the `⋯` isn't drawn.
 */
import { Alert } from "react-native";
import { blockActionLabel } from "@repo/chat-core/block-copy";
import { CHAT_TIMEOUT_COPY } from "@repo/chat-core/chat-timeout";
import { CHAT_MUTE_COPY, type NamedChatMute } from "@repo/chat-core/chat-mute";
import { CORRECTION_MENU_LABEL } from "@repo/validation";
import {
  REMOVE_CONFIRM_BODY,
  REMOVE_FROM_CHAPTER_LABEL,
  removeConfirmTitle,
} from "@repo/hooks/member-removal-copy";
import { openItemMenu } from "@/components/item-actions-menu";
import type { FocusReturn } from "@/lib/overlay";

export type MemberMenuAction =
  | "edit"
  | "time-out"
  | "lift-timeout"
  // Chat mutes (#6334): mute in all channels, and unmute in one channel by
  // its id or in all channels (`unmute:everywhere`).
  | "mute-everywhere"
  | `unmute:${string}`
  | "block"
  | "unblock"
  | "remove";

/** The menu's rows, in order, or none when the `⋯` has nothing to hold. */
export function memberMenuActions({
  canEdit = false,
  canTimeOut = false,
  timedOut = false,
  canMute = false,
  mutes = [],
  canBlock,
  isBlocked,
  canRemove,
}: {
  /** The API's `viewer_can_edit_profile`, already false on the viewer's own profile. */
  canEdit?: boolean;
  /** The API's `viewer_can_timeout` (#6006), already false on the viewer's own profile. */
  canTimeOut?: boolean;
  /** A timeout is running, so the row lifts it instead (#6006). */
  timedOut?: boolean;
  /** The API's `viewer_can_mute` (#6334), already false on the viewer's own profile. */
  canMute?: boolean;
  /** Their mutes the viewer can see (`channelId` null: all channels), each an Unmute row. */
  mutes?: readonly NamedChatMute[];
  /** Another real member, not the viewer or the system actor. */
  canBlock: boolean;
  isBlocked: boolean;
  /** The API's `viewer_can_remove`, already false on the viewer's own profile. */
  canRemove: boolean;
}): MemberMenuAction[] {
  const actions: MemberMenuAction[] = [];
  if (canEdit) actions.push("edit");
  // Moderation, before Block and the removal it stops short of (as on web).
  if (canTimeOut) actions.push(timedOut ? "lift-timeout" : "time-out");
  // Muting in one channel starts from a message, where the channel is; the
  // profile mutes in all channels and unmutes each.
  if (canMute) {
    if (!mutes.some((mute) => mute.channelId === null)) {
      actions.push("mute-everywhere");
    }
    for (const mute of mutes) {
      actions.push(`unmute:${mute.channelId ?? EVERYWHERE}`);
    }
  }
  if (canBlock) actions.push(isBlocked ? "unblock" : "block");
  if (canRemove) actions.push("remove");
  return actions;
}

const EVERYWHERE = "everywhere";

/**
 * What an Unmute row lifts: `{ channelId }`, `null` for the mute on all
 * channels; or `null` for any other row.
 */
export function unmuteChannelOf(
  action: MemberMenuAction,
): { channelId: string | null } | null {
  if (!action.startsWith("unmute:")) return null;
  const id = action.slice("unmute:".length);
  return { channelId: id === EVERYWHERE ? null : id };
}

/** A row's label: `Block <name>` is `block-copy`'s on every surface. */
function memberMenuLabel(
  action: MemberMenuAction,
  name: string,
  mutes: readonly NamedChatMute[],
): string {
  const unmuteChannel = unmuteChannelOf(action);
  if (unmuteChannel !== null) {
    const channelName =
      unmuteChannel.channelId === null
        ? null
        : (mutes.find((mute) => mute.channelId === unmuteChannel.channelId)
            ?.channelName ?? "");
    return CHAT_MUTE_COPY.unmute(channelName);
  }
  if (action === "mute-everywhere") return CHAT_MUTE_COPY.action(null);
  switch (action) {
    case "edit":
      return CORRECTION_MENU_LABEL;
    case "time-out":
      return CHAT_TIMEOUT_COPY.action;
    case "lift-timeout":
      return CHAT_TIMEOUT_COPY.lift;
    case "block":
      return blockActionLabel(name);
    case "unblock":
      return `Unblock ${name}`;
    case "remove":
      return REMOVE_FROM_CHAPTER_LABEL;
  }
  return action;
}

const DESTRUCTIVE: ReadonlySet<MemberMenuAction> = new Set(["block", "remove"]);

/**
 * Opens the menu: the glass menu (`openItemMenu`), closed by a tap outside
 * or back.
 */
export function showMemberMenu(
  name: string,
  actions: readonly MemberMenuAction[],
  onPick: (action: MemberMenuAction) => void,
  /** The ⋯'s press, so the menu opens under it. */
  at?: { pageY?: number; trigger?: FocusReturn | null },
  /** The channels the Unmute rows name (#6334). */
  mutes: readonly NamedChatMute[] = [],
): void {
  if (actions.length === 0) return;
  openItemMenu(
    {
      title: name,
      actions: actions.map((action) => ({
        key: action,
        label: memberMenuLabel(action, name, mutes),
        destructive: DESTRUCTIVE.has(action),
        run: () => onPick(action),
      })),
    },
    at,
  );
}

/**
 * Asks before removing, as web's confirm dialog does: Cancel, then the
 * destructive verb naming its object.
 */
export function confirmRemoveMember({
  name,
  run,
}: {
  name: string;
  run: () => void;
}): void {
  Alert.alert(removeConfirmTitle(name), REMOVE_CONFIRM_BODY, [
    { text: "Cancel", style: "cancel" },
    { text: REMOVE_FROM_CHAPTER_LABEL, style: "destructive", onPress: run },
  ]);
}

/**
 * Asks before lifting a timeout early (#6006), as web's confirm dialog does:
 * Cancel, then the verb.
 */
export function confirmLiftTimeout({
  name,
  run,
}: {
  name: string;
  run: () => void;
}): void {
  Alert.alert(
    CHAT_TIMEOUT_COPY.liftConfirmTitle(name),
    CHAT_TIMEOUT_COPY.liftConfirmBody,
    [
      { text: "Cancel", style: "cancel" },
      { text: CHAT_TIMEOUT_COPY.lift, onPress: run },
    ],
  );
}

/**
 * Asks before unmuting (#6334), as web's confirm dialog does: Cancel, then
 * the verb naming the channel.
 */
export function confirmUnmute({
  name,
  channelName,
  run,
}: {
  name: string;
  /** `null` for the mute on all channels. */
  channelName: string | null;
  run: () => void;
}): void {
  Alert.alert(
    CHAT_MUTE_COPY.unmuteConfirmTitle(name, channelName),
    CHAT_MUTE_COPY.unmuteConfirmBody,
    [
      { text: "Cancel", style: "cancel" },
      { text: CHAT_MUTE_COPY.unmute(channelName), onPress: run },
    ],
  );
}
