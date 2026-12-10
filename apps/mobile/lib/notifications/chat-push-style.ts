import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

/**
 * Whether this install draws its chat pushes itself, as a message from the
 * sender with their photo (#6035). Sent with the push token as
 * `draws_chat_pushes`: the API then sends this phone its chat pushes as
 * data-only messages, which only the app's own code
 * (`modules/chat-push`) shows while the app is in the background.
 *
 * A wrong `true` would cost the member every backgrounded chat push, so the
 * native module answers from the running system (Android routes
 * expo-notifications' events to the app's own receiver) rather than from its
 * mere presence, and anything else answers `false`: iOS (its Notification
 * Service Extension needs no data-only push), Expo Go, a build from before the
 * module, or a read that throws. `false` keeps today's push, which Android
 * draws without the photo.
 */
type ChatPushModule = {
  drawsChatPushes(): boolean;
  clearChatShortcuts?(): void;
  chatPushStacks?(): Record<string, string[]>;
};

function chatPushModule(): ChatPushModule | null {
  if (Platform.OS !== "android") return null;
  return requireOptionalNativeModule<ChatPushModule>("FrappChatPush");
}

export function drawsChatPushes(): boolean {
  try {
    const native = chatPushModule();
    return (
      typeof native?.drawsChatPushes === "function" &&
      native.drawsChatPushes() === true
    );
  } catch {
    return false;
  }
}

/**
 * At sign-out, removes the conversation shortcuts chat pushes published on
 * Android (the launcher's long-press menu, the system's conversation
 * settings), so the next person on the phone doesn't see the last member's
 * conversations, names and photos. It also cancels the stacked chat entries
 * in the tray (#7079), which the next member's pushes would otherwise join.
 * A no-op anywhere the module isn't.
 */
export function clearChatShortcuts(): void {
  try {
    const native = chatPushModule();
    if (typeof native?.clearChatShortcuts === "function") {
      native.clearChatShortcuts();
    }
  } catch {
    // Best effort: a failure here must not block sign-out.
  }
}

/**
 * Every message each stacked chat entry in the Android tray quotes, by the
 * entry's identifier (#7079). A conversation's pushes share one entry, whose
 * `data` is its newest push's, so this names the earlier messages for
 * `pushesQuotingMessages`. Empty anywhere the module isn't (iOS, Expo Go, a
 * build from before stacking) or the read fails: the sweep then matches by
 * `data.messageId` alone, as before.
 */
export function chatPushStacks(): ReadonlyMap<string, readonly string[]> {
  try {
    const native = chatPushModule();
    if (typeof native?.chatPushStacks !== "function") return new Map();
    const stacks = native.chatPushStacks();
    if (stacks === null || typeof stacks !== "object") return new Map();
    return new Map(
      Object.entries(stacks).filter(
        (entry): entry is [string, string[]] =>
          Array.isArray(entry[1]) &&
          entry[1].every((id) => typeof id === "string"),
      ),
    );
  } catch {
    return new Map();
  }
}
