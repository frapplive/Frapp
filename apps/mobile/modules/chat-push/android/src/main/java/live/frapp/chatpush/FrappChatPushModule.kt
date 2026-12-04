package live.frapp.chatpush

import android.content.Intent
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.notifications.service.NotificationsService

/**
 * Tells the app's JavaScript whether this install draws chat pushes itself,
 * and clears the conversation shortcuts those pushes published at sign-out.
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

    // At sign-out: the conversation shortcuts chat pushes published.
    Function("clearChatShortcuts") {
      appContext.reactContext?.let { ChatNotifications.clearShortcuts(it) }
      Unit
    }
  }
}
