package live.frapp.chatpush

import android.content.Context
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.interfaces.HandlingDelegate
import expo.modules.notifications.service.interfaces.PresentationDelegate

/**
 * expo-notifications' receiver with Frapp's chat push handling and drawing
 * (#6035). Registered in this module's manifest at a higher priority than the
 * library's own, which is how the library picks the receiver every
 * notification event goes to.
 */
class FrappNotificationsService : NotificationsService() {
  override fun getHandlingDelegate(context: Context): HandlingDelegate =
    ChatPushHandlingDelegate(context)

  override fun getPresentationDelegate(context: Context): PresentationDelegate =
    ChatPushPresentationDelegate(context)
}
