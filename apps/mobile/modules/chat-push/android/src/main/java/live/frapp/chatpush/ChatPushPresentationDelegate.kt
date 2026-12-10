package live.frapp.chatpush

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Context
import android.service.notification.StatusBarNotification
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import kotlinx.coroutines.runBlocking

/**
 * Draws chat pushes as conversations ([ChatNotifications]) and everything else
 * exactly as expo-notifications does.
 *
 * A chat push is posted under its conversation's [ChatPush.stackKey] as its
 * tag (#7079), so a conversation is one tray entry that grows with each
 * message instead of one entry per message. expo-notifications assumes a
 * notification's tag is its request's identifier, so [dismissNotifications]
 * finds a stacked entry by the identifier of the push it last drew.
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
    val chat = ChatPush.from(notification)
    if (behavior?.shouldPresentAlert == false || chat == null) {
      super.presentNotification(notification, behavior)
      return
    }
    val request = notification.notificationRequest
    try {
      val built = runBlocking { createNotification(notification, behavior) }
      NotificationManagerCompat.from(context).notify(chat.stackKey ?: request.identifier, getNotifyId(request), built)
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
      val previous = chat.stackKey?.let { key -> active().find { it.tag == key && it.id == getNotifyId(null) } }
      ChatNotifications.style(context, stock, chat, notification.originDate, previous?.notification)
    } catch (e: Exception) {
      Log.w(TAG, "Chat push styling failed; showing it as plain text", e)
      ChatNotifications.plain(context, stock, chat)
    }
  }

  /**
   * Cancels each notification by its real tag and id. A stacked chat entry's
   * tag is its [ChatPush.stackKey], not the identifier the app knows it by
   * (the newest push's), so the stock lookup, which cancels `(identifier, 0)`,
   * would miss it. Anything not found that way, a foreign notification
   * included, goes to the stock dismissal as before.
   */
  override fun dismissNotifications(identifiers: Collection<String>) {
    val unmatched = identifiers.filter { identifier ->
      val match = try {
        active().find { getNotification(it)?.notificationRequest?.identifier == identifier }
      } catch (e: Exception) {
        Log.w(TAG, "Reading the tray failed; dismissing as built", e)
        null
      }
      if (match != null && match.tag != identifier) {
        NotificationManagerCompat.from(context).cancel(match.tag, match.id)
        false
      } else {
        true
      }
    }
    if (unmatched.isNotEmpty()) super.dismissNotifications(unmatched)
  }

  /**
   * Each stacked chat entry in the tray, by the identifier the app knows it by
   * (its newest push's), with every message it quotes ([ChatNotifications.MESSAGE_IDS]).
   * The app reads the newest push's `data.messageId` from the entry itself; this
   * names the earlier ones, so deleting any message takes its whole entry out
   * of the tray (#4470).
   */
  internal fun stackedMessageIds(): Map<String, List<String>> =
    active().mapNotNull { sbn ->
      val ids = sbn.notification.extras.getStringArray(ChatNotifications.MESSAGE_IDS)
        ?.filterNotNull()
        ?.takeIf { it.isNotEmpty() }
        ?: return@mapNotNull null
      val identifier = getNotification(sbn)?.notificationRequest?.identifier ?: return@mapNotNull null
      identifier to ids
    }.toMap()

  /** This app's notifications in the tray now. */
  private fun active(): List<StatusBarNotification> =
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
      .activeNotifications
      .toList()

  private companion object {
    const val TAG = "FrappChatPush"
  }
}
