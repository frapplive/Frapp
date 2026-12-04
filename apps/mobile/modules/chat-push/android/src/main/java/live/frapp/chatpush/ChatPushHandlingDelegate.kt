package live.frapp.chatpush

import android.content.Context
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationResponse
import expo.modules.notifications.notifications.model.RemoteNotificationContent
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoHandlingDelegate
import expo.modules.notifications.service.interfaces.HandlingDelegate

/**
 * Shows a data-only chat push that arrives while the app is in the background
 * or not running, and hands everything else to expo-notifications' own
 * delegate (a final class, so this wraps it rather than extending it).
 *
 * The API sends a chat push to a phone that draws them itself as a data-only
 * FCM message, because a notification message is drawn by Firebase while the
 * app is in the background and never reaches the app's code to be restyled.
 * The stock delegate shows a background data-only message only when FCM's own
 * data carries a `title` or `message`, which Expo's push service never sets,
 * so without this a chat push to a backgrounded phone would show nothing.
 * In the foreground the stock path already asks the app's notification
 * handler and presents the push through [ChatPushPresentationDelegate].
 */
class ChatPushHandlingDelegate(private val context: Context) : HandlingDelegate {
  private val stock = ExpoHandlingDelegate(context)

  override fun handleNotification(notification: Notification) {
    if (!stock.isAppInForeground() && isDataOnlyChatPush(notification)) {
      NotificationsService.present(context, notification)
      return
    }
    stock.handleNotification(notification)
  }

  override fun handleNotificationResponse(notificationResponse: NotificationResponse) =
    stock.handleNotificationResponse(notificationResponse)

  override fun handleNotificationsDropped() = stock.handleNotificationsDropped()

  private fun isDataOnlyChatPush(notification: Notification): Boolean {
    val content = notification.notificationRequest?.content as? RemoteNotificationContent
    return content?.isDataOnly == true && ChatPush.from(notification) != null
  }
}
