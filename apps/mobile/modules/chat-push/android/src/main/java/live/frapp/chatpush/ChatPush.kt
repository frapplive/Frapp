package live.frapp.chatpush

import expo.modules.notifications.notifications.model.Notification
import org.json.JSONObject

/**
 * A chat push from a named member, read from the push's data: who sent it and
 * the conversation it belongs to, so the phone can draw it as a message from
 * them with their photo (#6035, the Android half of #6024).
 *
 * The API puts the sender under `communication`
 * (`{ senderId, senderName, senderImageUrl?, groupName? }`, `PushCommunication`
 * in `apps/api/src/domain/adapters/notification.interface.ts`), the same object
 * the iPhone's Notification Service Extension reads. Expo hands the push's data
 * to expo-notifications as the FCM data key `body`, which becomes
 * `content.body` here.
 *
 * A push sent to a phone that draws chat pushes itself is data-only, so it has
 * no title or text of its own: the API puts them in `data.alert`
 * (`{ title, body }`). A push that arrives as an ordinary notification (the
 * app is open, or the phone registered before this build) keeps them in its
 * content instead, so either is read. A quieted push says so in
 * `alert.silent`, since a data-only message has no sound setting of its own.
 *
 * The API makes a push data-only whenever it carries `communication`, and only
 * this module shows a data-only push in the background. So a push with an
 * `alert` is still read when its sender can't be (a missing or blank
 * `senderName`): it has no [senderName] then and is drawn as plain text,
 * never dropped.
 */
internal data class ChatPush(
  /** Null when the push carries no readable sender: then it is drawn as plain text. */
  val senderId: String?,
  val senderName: String?,
  /** An https URL to the sender's photo, or null when they have none. */
  val senderImageUrl: String?,
  /** The conversation's name when it is a group (`#general`); null for a DM. */
  val groupName: String?,
  /** One per conversation, for its shortcut: `chat:<channelId>`, else `sender:<id>`, else null. */
  val conversationId: String?,
  val title: String?,
  val text: String?,
  /** `alert.silent`: a quieted push (quiet hours), posted without a sound. */
  val silent: Boolean,
) {
  companion object {
    fun from(notification: Notification): ChatPush? {
      val content = notification.notificationRequest?.content ?: return null
      val data = content.body ?: return null
      val communication = data.optJSONObject("communication")
      val alert = data.optJSONObject("alert")
      val senderId = communication?.nonBlank("senderId")
      val senderName = communication?.nonBlank("senderName")
      val hasSender = senderId != null && senderName != null
      val title = alert?.nonBlank("title") ?: content.title?.takeIf { it.isNotBlank() }
      val text = alert?.nonBlank("body") ?: content.text?.takeIf { it.isNotBlank() }
      // Not a chat push: no sender, and nothing the API wrote for this module.
      if (!hasSender && (alert == null || (title == null && text == null))) return null
      val channelId = data.optJSONObject("target")?.nonBlank("channelId")
      return ChatPush(
        senderId = senderId.takeIf { hasSender },
        senderName = senderName.takeIf { hasSender },
        senderImageUrl = communication?.nonBlank("senderImageUrl")?.takeIf { it.startsWith("https://") },
        groupName = communication?.nonBlank("groupName"),
        conversationId = channelId?.let { "chat:$it" } ?: senderId?.takeIf { hasSender }?.let { "sender:$it" },
        title = title,
        text = text,
        silent = alert?.optBoolean("silent") == true,
      )
    }

    private fun JSONObject.nonBlank(key: String): String? =
      if (isNull(key)) null else optString(key).trim().takeIf { it.isNotEmpty() }
  }
}
