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
   * The extra on a stacked notification that lists the messages it shows,
   * oldest first and one per message (blank for a push that carried no
   * `messageId`), so a deleted message's entry can be found and taken out of
   * the tray (#4470, #7079). Read through [ChatPushPresentationDelegate].
   */
  const val MESSAGE_IDS = "live.frapp.chatpush.MESSAGE_IDS"

  /**
   * How many messages a stack keeps: what `MessagingStyle` itself keeps
   * (`MAXIMUM_RETAINED_MESSAGES`). [MESSAGE_IDS] holds one entry per message,
   * so trimming both to this keeps them in step.
   */
  private const val MAX_STACKED = 25

  /**
   * The push as a message from its sender. A push with no readable sender
   * ([ChatPush.senderName] null) is drawn by [plain] instead.
   *
   * [earlier] is the conversation's entry already in the tray, read back by
   * [stacked] (#7079): this message is added after its messages, so a
   * conversation is one entry listing its latest messages, the way the iPhone
   * stacks a `thread-id`. [earlierIds] are that entry's [MESSAGE_IDS]. Every
   * message still alerts (Paul's pick, 2026-12-10): no `setOnlyAlertOnce`.
   */
  fun style(
    context: Context,
    stock: Notification,
    chat: ChatPush,
    date: Date?,
    earlier: NotificationCompat.MessagingStyle? = null,
    earlierIds: List<String> = emptyList(),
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
    val style = (earlier?.let { withoutRepeatedPhotos(it, chat.senderId) } ?: NotificationCompat.MessagingStyle(reader))
      .setConversationTitle(chat.groupName)
      .setGroupConversation(chat.groupName != null)
      .addMessage(text, date?.time ?: System.currentTimeMillis(), sender)
    val messageIds = ((if (earlier != null) earlierIds else emptyList()) + (chat.messageId ?: ""))
      .takeLast(MAX_STACKED)

    val builder = NotificationCompat.Builder(context, stock)
      .setStyle(style)
      .setContentTitle(chat.title ?: senderName)
      .setContentText(text)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .addExtras(Bundle().apply { putStringArray(MESSAGE_IDS, messageIds.toTypedArray()) })
    if (chat.silent) builder.setSilent(true)
    // A group has no picture of its own, so the sender's stands in, as it does
    // on the iPhone. Layouts that don't draw the conversation avatar draw this.
    avatar?.let { builder.setLargeIcon(it) }
    channel(context)?.let { builder.setChannelId(it) }
    shortcut(context, chat, senderName, sender, icon)?.let { builder.setShortcutInfo(it) }
    return builder.build()
  }

  /**
   * The messages [previous] shows, or null when it has none to read back (it
   * was drawn plain) or reading fails. The caller then posts the push on its
   * own, beside the entry, so neither is lost.
   */
  fun stacked(previous: Notification): NotificationCompat.MessagingStyle? =
    try {
      NotificationCompat.MessagingStyle.extractMessagingStyleFromNotification(previous)
        ?.takeIf { it.messages.isNotEmpty() }
    } catch (e: Exception) {
      Log.w(TAG, "Reading the conversation's earlier messages failed; showing this one alone", e)
      null
    }

  /** The [MESSAGE_IDS] [previous] carries, blanks included, one per message. */
  fun messageIds(previous: Notification): List<String> =
    previous.extras?.getStringArray(MESSAGE_IDS)?.map { it ?: "" } ?: emptyList()

  /**
   * [style] with each sender's photo kept only on their latest message, and
   * not at all for [newSenderId], whose newest message brings it again. A
   * photo is up to 192 px square, carried in the notification itself, so 25
   * messages each holding one would make a notification too large to post.
   * Android draws a sender's photo once per run of their messages anyway.
   */
  private fun withoutRepeatedPhotos(
    style: NotificationCompat.MessagingStyle,
    newSenderId: String?,
  ): NotificationCompat.MessagingStyle {
    val messages = style.messages.toList()
    val lastByKey = HashMap<String, Int>()
    messages.forEachIndexed { i, m -> m.person?.key?.let { lastByKey[it] = i } }
    val copy = NotificationCompat.MessagingStyle(style.user)
    messages.forEachIndexed { i, m ->
      val person = m.person
      val key = person?.key
      val keepPhoto = key != null && key != newSenderId && lastByKey[key] == i
      val drawn = if (person == null || keepPhoto || person.icon == null) person else person.toBuilder().setIcon(null).build()
      copy.addMessage(NotificationCompat.MessagingStyle.Message(m.text, m.timestamp, drawn))
    }
    return copy
  }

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
