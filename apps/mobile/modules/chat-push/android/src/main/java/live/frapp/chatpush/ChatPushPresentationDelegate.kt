package live.frapp.chatpush

import android.annotation.SuppressLint
import android.app.NotificationManager
import android.content.Context
import android.os.SystemClock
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
   *
   * Each push arrives on a thread of its own, so reading a conversation's
   * entry, adding to it and posting it again is done under [LOCK]: two
   * pushes drawn at once would otherwise both start from the same entry, and
   * the later post would drop the other's message.
   */
  @SuppressLint("MissingPermission")
  override fun presentNotification(notification: Notification, behavior: NotificationBehaviorRecord?) {
    val chat = ChatPush.from(notification)
    if (behavior?.shouldPresentAlert == false || chat == null) {
      super.presentNotification(notification, behavior)
      return
    }
    synchronized(LOCK) { present(notification, behavior, chat) }
  }

  @SuppressLint("MissingPermission")
  private fun present(notification: Notification, behavior: NotificationBehaviorRecord?, chat: ChatPush) {
    val request = notification.notificationRequest
    val notifyId = getNotifyId(request)
    val key = chat.stackKey
    val previous = key?.let { k -> active().find { it.tag == k && it.id == notifyId }?.notification }
    val previousIds = previous?.let { ChatNotifications.messageIds(it) } ?: emptyList()
    // A push delivered twice is already in its entry: drawing it again would
    // list it twice and alert again.
    if (chat.messageId != null && chat.messageId in previousIds) return
    val earlier = previous?.let { ChatNotifications.stacked(it) }
    // An entry whose messages can't be read back is left as it is, and this
    // push stands beside it rather than replacing it.
    var tag = if (key != null && (previous == null || earlier != null)) key else request.identifier
    val manager = NotificationManagerCompat.from(context)
    try {
      val stock = runBlocking { stockNotification(notification, behavior) }
      val built = try {
        ChatNotifications.style(
          context,
          stock,
          chat,
          notification.originDate,
          earlier.takeIf { tag == key },
          earlier?.let { aligned(previousIds, it.messages.size) } ?: emptyList(),
        )
      } catch (e: Exception) {
        Log.w(TAG, "Chat push styling failed; showing it as plain text", e)
        // Plain text has no messages to stack, so it stands on its own
        // rather than replacing the conversation's entry.
        tag = request.identifier
        ChatNotifications.plain(context, stock, chat)
      }
      if (tag == key && previous != null) paceUpdate()
      try {
        manager.notify(tag, notifyId, built)
      } catch (e: SecurityException) {
        throw e
      } catch (e: RuntimeException) {
        if (tag != key || previous == null) {
          Log.w(TAG, "Chat push not posted", e)
          return
        }
        // The stacked entry could not be posted (too large to hand to the
        // system, say): post this message on its own, so it is never lost.
        Log.w(TAG, "Stacked chat push not posted; posting it on its own", e)
        val alone = try {
          ChatNotifications.style(context, stock, chat, notification.originDate)
        } catch (styling: Exception) {
          ChatNotifications.plain(context, stock, chat)
        }
        manager.notify(request.identifier, notifyId, alone)
      }
      lastUpdateAt = SystemClock.elapsedRealtime()
    } catch (e: SecurityException) {
      // Notifications turned off for the app (Android 13+ permission).
      Log.w(TAG, "Chat push not posted", e)
    }
  }

  private suspend fun stockNotification(
    notification: Notification,
    behavior: NotificationBehaviorRecord?,
  ): android.app.Notification = super.createNotification(notification, behavior)

  /**
   * Android drops an update to a posted notification, without an error, when
   * an app updates faster than about five a second (NotificationManagerService's
   * enqueue rate). A burst delivered at once (a phone coming back online) would
   * lose messages, so updates to an entry are spaced out a little. Only
   * updates are limited; a new entry posts at once.
   */
  private fun paceUpdate() {
    val wait = lastUpdateAt + MIN_UPDATE_GAP_MS - SystemClock.elapsedRealtime()
    if (wait > 0) SystemClock.sleep(wait)
  }

  /**
   * Cancels each notification by its real tag and id. A stacked chat entry's
   * tag is its [ChatPush.stackKey], not the identifier the app knows it by
   * (the newest push's), so the stock lookup, which cancels `(identifier, 0)`,
   * would miss it. Anything not found that way, a foreign notification
   * included, goes to the stock dismissal as before.
   */
  override fun dismissNotifications(identifiers: Collection<String>) {
    val tray = try {
      active().filter { sbn -> sbn.tag?.let { tag -> isStack(tag) && tag !in identifiers } == true }
    } catch (e: Exception) {
      Log.w(TAG, "Reading the tray failed; dismissing as built", e)
      emptyList()
    }
    val unmatched = identifiers.filter { identifier ->
      val match = tray.find { getNotification(it)?.notificationRequest?.identifier == identifier }
      if (match != null) NotificationManagerCompat.from(context).cancel(match.tag, match.id)
      match == null
    }
    if (unmatched.isNotEmpty()) super.dismissNotifications(unmatched)
  }

  /**
   * Each stacked chat entry in the tray, by the identifier the app knows it by
   * (its newest push's), with every message it shows ([ChatNotifications.MESSAGE_IDS]).
   * The app reads the newest push's `data.messageId` from the entry itself; this
   * names the earlier ones, so the deleted-message sweeps can ask about them and
   * take the whole entry out of the tray (#4470).
   */
  internal fun stackedMessageIds(): Map<String, List<String>> =
    active().mapNotNull { sbn ->
      val ids = sbn.notification.extras.getStringArray(ChatNotifications.MESSAGE_IDS)
        ?.filterNotNull()
        ?.filter { it.isNotBlank() }
        ?.takeIf { it.isNotEmpty() }
        ?: return@mapNotNull null
      val identifier = getNotification(sbn)?.notificationRequest?.identifier ?: return@mapNotNull null
      identifier to ids
    }.toMap()

  /**
   * Cancels every stacked chat entry, at sign-out: the next member's push
   * would otherwise be added to an entry drawn for the last one, carrying
   * their messages into it.
   */
  internal fun dismissStacks() {
    active()
      .filter { sbn -> sbn.tag?.let { isStack(it) } == true }
      .forEach { NotificationManagerCompat.from(context).cancel(it.tag, it.id) }
  }

  /** This app's notifications in the tray now. */
  private fun active(): List<StatusBarNotification> =
    (context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
      .activeNotifications
      .toList()

  private companion object {
    const val TAG = "FrappChatPush"

    /** Tags a stacked entry has ([ChatPush.stackKey]); a request identifier never starts so. */
    val STACK_PREFIXES = listOf("chat:", "sender:")

    /** Over five a second is dropped; this leaves room. */
    const val MIN_UPDATE_GAP_MS = 250L

    val LOCK = Any()

    @Volatile
    var lastUpdateAt = 0L

    fun isStack(tag: String): Boolean = STACK_PREFIXES.any { tag.startsWith(it) }

    /** [ids] lined up with an entry's [count] messages, padded with blanks in front. */
    fun aligned(ids: List<String>, count: Int): List<String> =
      List((count - ids.size).coerceAtLeast(0)) { "" } + ids.takeLast(count)
  }
}
