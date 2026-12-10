package live.frapp.chatpush

import android.app.Notification
import android.content.Context
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.Person
import androidx.core.content.pm.ShortcutInfoCompat
import androidx.core.content.pm.ShortcutManagerCompat
import androidx.core.graphics.drawable.IconCompat
import java.util.Date

/**
 * Restyles the notification expo-notifications built for a chat push as an
 * Android conversation: a message from its sender with their photo (or
 * initials), the conversation's name when it is a group, and a long-lived
 * shortcut per conversation, the way Messages and WhatsApp draw theirs.
 *
 * It starts from the stock notification (`NotificationCompat.Builder(context,
 * notification)` copies it), so everything the app relies on stays: the tap
 * intent that routes through `data.target`, and the extras that carry the
 * push's data and its marshalled request, which `getPresentedNotificationsAsync`
 * reads to clear a channel's pushes once it is read.
 */
internal object ChatNotifications {
  private const val TAG = "FrappChatPush"

  /**
   * The channel the app creates for every push (`ANDROID_CHANNEL_ID` in
   * `apps/mobile/lib/notifications/push.ts`, "Chapter notifications"). A
   * data-only push names no channel, so the stock builder would put it on
   * expo-notifications' fallback channel instead.
   */
  private const val CHANNEL_ID = "default"

  /** What Android calls a conversation shortcut (`ShortcutInfo.SHORTCUT_CATEGORY_CONVERSATION`). */
  private const val CONVERSATION_CATEGORY = "android.shortcut.conversation"

  /** Text for a push that somehow carries none: never an empty message. */
  private const val FALLBACK_TEXT = "New message"

  /**
   * Shortcut ids this module publishes start with one of these
   * ([ChatPush.conversationId]), so [clearShortcuts] removes only its own.
   */
  private val SHORTCUT_PREFIXES = listOf("chat:", "sender:")

  /**
   * The extra on a stacked notification that lists the messages it quotes,
   * oldest first, so a deleted message's stack can be found and taken out of
   * the tray (#4470, #7079). Read by [FrappChatPushModule]'s `chatPushStacks`.
   */
  const val MESSAGE_IDS = "live.frapp.chatpush.MESSAGE_IDS"

  /**
   * How many messages a stack keeps: what `MessagingStyle` itself keeps
   * (`MAXIMUM_RETAINED_MESSAGES`), so the ids never name a message the tray
   * no longer shows.
   */
  private const val MAX_STACKED = 25

  /**
   * The push as a message from its sender. A push with no readable sender
   * ([ChatPush.senderName] null) is drawn by [plain] instead.
   *
   * [previous] is the conversation's notification already in the tray, if
   * any (#7079): its messages are kept and this one added after them, so a
   * conversation is one entry listing its latest messages, the way the
   * iPhone stacks a `thread-id`. Every message still alerts (Paul's pick,
   * 2026-12-10): no `setOnlyAlertOnce`. When the earlier messages can't be
   * read back, the push is drawn on its own rather than lost.
   */
  fun style(
    context: Context,
    stock: Notification,
    chat: ChatPush,
    date: Date?,
    previous: Notification? = null,
  ): Notification {
    val senderName = chat.senderName ?: return plain(context, stock, chat)
    val avatar: Bitmap? = Avatars.photo(chat.senderImageUrl) ?: Avatars.initials(senderName)
    val icon = avatar?.let { IconCompat.createWithBitmap(it) }
    val sender = Person.Builder()
      .setName(senderName)
      .setKey(chat.senderId)
      .setIcon(icon)
      .build()
    // The reader. MessagingStyle names them only beside their own replies,
    // and Frapp's pushes carry none.
    val reader = Person.Builder().setName("You").build()

    val text = chat.text ?: FALLBACK_TEXT
    val earlier = previous?.let { stacked(it) }
    val style = (earlier ?: NotificationCompat.MessagingStyle(reader))
      .setConversationTitle(chat.groupName)
      .setGroupConversation(chat.groupName != null)
      .addMessage(text, date?.time ?: System.currentTimeMillis(), sender)
    val messageIds = (if (earlier != null) previousIds(previous) else emptyList()) +
      listOfNotNull(chat.messageId)

    val builder = NotificationCompat.Builder(context, stock)
      .setStyle(style)
      .setContentTitle(chat.title ?: senderName)
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
    if (messageIds.isNotEmpty()) {
      builder.addExtras(Bundle().apply { putStringArray(MESSAGE_IDS, messageIds.takeLast(MAX_STACKED).toTypedArray()) })
    }
    if (chat.silent) builder.setSilent(true)
    // A group has no picture of its own, so the sender's stands in, as it does
    // on the iPhone. Layouts that don't draw the conversation avatar draw this.
    avatar?.let { builder.setLargeIcon(it) }
    channel(context)?.let { builder.setChannelId(it) }
    shortcut(context, chat, senderName, sender, icon)?.let { builder.setShortcutInfo(it) }
    return builder.build()
  }

  /** The messages [previous] shows, or null when they can't be read back. */
  private fun stacked(previous: Notification): NotificationCompat.MessagingStyle? =
    try {
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(previous)
    } catch (e: Exception) {
      Log.w(TAG, "Reading the conversation's earlier messages failed; showing this one alone", e)
      null
    }

  /** The message ids [previous] carries in [MESSAGE_IDS]. */
  private fun previousIds(previous: Notification?): List<String> =
    previous?.extras?.getStringArray(MESSAGE_IDS)?.filterNotNull() ?: emptyList()

  /**
   * The push as plain text: what a chat push falls back to when the styling
   * fails, so a data-only push, which has no text of its own, still says
   * something. Returns [stock] when even this fails.
   */
  fun plain(context: Context, stock: Notification, chat: ChatPush): Notification =
    try {
      val text = chat.text ?: FALLBACK_TEXT
      NotificationCompat.Builder(context, stock)
        .setContentTitle(chat.title ?: chat.senderName ?: context.applicationInfo.loadLabel(context.packageManager))
        .setContentText(text)
        .setStyle(NotificationCompat.BigTextStyle().bigText(text))
        .setSilent(chat.silent)
        .also { builder -> channel(context)?.let { builder.setChannelId(it) } }
        .build()
    } catch (e: Exception) {
      Log.w(TAG, "Plain chat push failed; showing it as built", e)
      stock
    }

  /** [CHANNEL_ID] when the app has created it, else null to keep the stock one. */
  private fun channel(context: Context): String? {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return null
    return NotificationManagerCompat.from(context)
      .getNotificationChannel(CHANNEL_ID)
      ?.id
  }

  /**
   * Publishes the conversation's long-lived shortcut, which Android 11 and
   * later need to treat the push as a conversation (the conversation section,
   * its avatar, per-conversation settings). Like every messaging app's, these
   * also list the latest conversations on the launcher's long-press menu: the
   * flag that would hide them there (`setExcludedFromSurfaces`) stops them
   * being published at all. Tapping one opens the app. Null when it fails:
   * the push then shows as a message without the conversation treatment.
   */
  private fun shortcut(
    context: Context,
    chat: ChatPush,
    senderName: String,
    sender: Person,
    icon: IconCompat?,
  ): ShortcutInfoCompat? =
    try {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val id = chat.conversationId
      if (launch == null || id == null) {
        null
      } else {
        val builder = ShortcutInfoCompat.Builder(context, id)
          .setIsConversation()
          .setShortLabel(chat.groupName ?: senderName)
          .setIcon(icon ?: IconCompat.createWithResource(context, context.applicationInfo.icon))
          .setIntent(launch)
          .setCategories(setOf(CONVERSATION_CATEGORY))
        // A DM's shortcut is the person; a group's is the conversation.
        if (chat.groupName == null) builder.setPerson(sender)
        val shortcut = builder.build()
        ShortcutManagerCompat.pushDynamicShortcut(context, shortcut)
        shortcut
      }
    } catch (e: Exception) {
      Log.w(TAG, "Conversation shortcut failed", e)
      null
    }

  /**
   * Removes every conversation shortcut this module published, at sign-out,
   * so the next person to use the phone doesn't find the last member's
   * conversations, names and photos on the launcher's long-press menu or in
   * Android's conversation settings. Long-lived shortcuts outlive
   * `removeAllDynamicShortcuts` (the system caches them for its conversation
   * surfaces), so they are removed by id.
   */
  fun clearShortcuts(context: Context) {
    try {
      val ids = ShortcutManagerCompat
        .getShortcuts(
          context,
          ShortcutManagerCompat.FLAG_MATCH_DYNAMIC or ShortcutManagerCompat.FLAG_MATCH_CACHED,
        )
        .map { it.id }
        .filter { id -> SHORTCUT_PREFIXES.any { id.startsWith(it) } }
        .distinct()
      if (ids.isNotEmpty()) ShortcutManagerCompat.removeLongLivedShortcuts(context, ids)
    } catch (e: Exception) {
      Log.w(TAG, "Clearing conversation shortcuts failed", e)
    }
  }
}
