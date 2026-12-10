package live.frapp.chatpush

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.notifications.service.NotificationsService

/**
 * Tells the app's JavaScript whether this install draws chat pushes itself,
 * which messages each stacked chat entry in the tray quotes, and clears the
 * conversation shortcuts those pushes published at sign-out.
 *
 * `drawsChatPushes`: whether this install draws chat pushes itself,
 * which it reports with its push token (`draws_chat_pushes`). The API sends a
 * phone that does its chat pushes as data-only messages; one that doesn't
 * would show them nothing in the background, so the answer is read from the
 * running system rather than assumed: true only when Android resolves the
 * library's notification events to [FrappNotificationsService].
 *
 * Read by `apps/mobile/lib/notifications/chat-push-style.ts`.
 */
class FrappChatPushModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("FrappChatPush")

    Function("drawsChatPushes") {
      val context = appContext.reactContext
      if (context == null) {
        false
      } else {
        val receiver = NotificationsService.findDesignatedBroadcastReceiver(
          context,
          Intent(NotificationsService.NOTIFICATION_EVENT_ACTION),
        )
        receiver?.name == FrappNotificationsService::class.java.name
      }
    }

    // Each stacked chat entry's identifier with every message it quotes
    // (#7079), for the sweep that takes deleted messages' pushes out of the
    // tray. Read by `apps/mobile/lib/notifications/chat-push-style.ts`.
    Function("chatPushStacks") {
      appContext.reactContext?.let { ChatPushPresentationDelegate(it).stackedMessageIds() }
        ?: emptyMap<String, List<String>>()
    }

    // At sign-out: the conversation shortcuts chat pushes published, and the
    // stacked chat entries (#7079), which the next member's pushes would
    // otherwise be added to.
    Function("clearChatShortcuts") {
      appContext.reactContext?.let { context ->
        ChatNotifications.clearShortcuts(context)
        try {
          ChatPushPresentationDelegate(context).dismissStacks()
        } catch (e: Exception) {
          android.util.Log.w("FrappChatPush", "Clearing stacked chat pushes failed", e)
        }
      }
      Unit
    }
  }
}
