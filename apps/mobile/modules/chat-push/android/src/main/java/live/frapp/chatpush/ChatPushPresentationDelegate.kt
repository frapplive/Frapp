package live.frapp.chatpush

import android.annotation.SuppressLint
import android.content.Context
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import kotlinx.coroutines.runBlocking

/**
 * Draws chat pushes as conversations ([ChatNotifications]) and everything else
 * exactly as expo-notifications does.
 */
class ChatPushPresentationDelegate(context: Context) : ExpoPresentationDelegate(context) {

  /**
   * A chat push is built and posted on this call's own thread, which is the
   * receiver's background thread inside `goAsync()`. The stock delegate hands
   * the build to a detached coroutine and returns, which lets the broadcast
   * finish while the photo is still downloading; in a process the push itself
   * started, nothing would then keep it alive until the notification posts.
   */
  @SuppressLint("MissingPermission")
  override fun presentNotification(notification: Notification, behavior: NotificationBehaviorRecord?) {
    if (behavior?.shouldPresentAlert == false || ChatPush.from(notification) == null) {
      super.presentNotification(notification, behavior)
      return
    }
    val request = notification.notificationRequest
    try {
      val built = runBlocking { createNotification(notification, behavior) }
      NotificationManagerCompat.from(context).notify(request.identifier, getNotifyId(request), built)
    } catch (e: SecurityException) {
      // Notifications turned off for the app (Android 13+ permission).
      Log.w(TAG, "Chat push not posted", e)
    }
  }

  override suspend fun createNotification(
    notification: Notification,
    notificationBehavior: NotificationBehaviorRecord?,
  ): android.app.Notification {
    val stock = super.createNotification(notification, notificationBehavior)
    val chat = ChatPush.from(notification) ?: return stock
    return try {
      ChatNotifications.style(context, stock, chat, notification.originDate)
    } catch (e: Exception) {
      Log.w(TAG, "Chat push styling failed; showing it as plain text", e)
      ChatNotifications.plain(context, stock, chat)
    }
  }

  private companion object {
    const val TAG = "FrappChatPush"
  }
}
