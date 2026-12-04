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
 */
internal data class ChatPush(
  val senderId: String,
  val senderName: String,
  /** An https URL to the sender's photo, or null when they have none. */
  val senderImageUrl: String?,
  /** The conversation's name when it is a group (`#general`); null for a DM. */
  val groupName: String?,
  /** One per conversation, for its shortcut: `chat:<channelId>`, else the sender. */
  val conversationId: String,
  val title: String?,
  val text: String?,
  /** `alert.silent`: a quieted push (quiet hours), posted without a sound. */
  val silent: Boolean,
) {
  companion object {
    fun from(notification: Notification): ChatPush? {
      val content = notification.notificationRequest?.content ?: return null
      val data = content.body ?: return null
      val communication = data.optJSONObject("communication") ?: return null
      val senderId = communication.nonBlank("senderId") ?: return null
      val senderName = communication.nonBlank("senderName") ?: return null
      val alert = data.optJSONObject("alert")
      val channelId = data.optJSONObject("target")?.nonBlank("channelId")
      return ChatPush(
        senderId = senderId,
        senderName = senderName,
        senderImageUrl = communication.nonBlank("senderImageUrl")?.takeIf { it.startsWith("https://") },
        groupName = communication.nonBlank("groupName"),
        conversationId = channelId?.let { "chat:$it" } ?: "sender:$senderId",
        title = alert?.nonBlank("title") ?: content.title?.takeIf { it.isNotBlank() },
        text = alert?.nonBlank("body") ?: content.text?.takeIf { it.isNotBlank() },
        silent = alert?.optBoolean("silent") == true,
      )
    }

    private fun JSONObject.nonBlank(key: String): String? =
      if (isNull(key)) null else optString(key).trim().takeIf { it.isNotEmpty() }
  }
}
