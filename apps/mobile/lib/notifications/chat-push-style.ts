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
type ChatPushModule = { drawsChatPushes(): boolean };

export function drawsChatPushes(): boolean {
  if (Platform.OS !== "android") return false;
  try {
    const native = requireOptionalNativeModule<ChatPushModule>("FrappChatPush");
    return (
      typeof native?.drawsChatPushes === "function" &&
      native.drawsChatPushes() === true
    );
  } catch {
    return false;
  }
}
