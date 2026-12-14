import { Linking } from "react-native";
import { appAlert } from "@/lib/ask";

/**
 * A permission is off for Frapp and the OS won't ask again: say so, and
 * offer Settings, the only place it can be turned back on. The platform alert
 * with Cancel and the verb, as WhatsApp and Instagram answer a denied camera
 * or photo library. iOS restarts the app when the permission changes there,
 * so nothing waits on the way back.
 */
export function offerSettings(
  title: string,
  reason: string,
  alert: typeof appAlert = appAlert,
): void {
  alert(title, reason, [
    { text: "Cancel", style: "cancel" },
    {
      text: "Open Settings",
      onPress: () => void Linking.openSettings().catch(() => undefined),
    },
  ]);
}

/** The camera is off for Frapp (#6464). */
export function offerCameraSettings(
  reason: string,
  alert: typeof appAlert = appAlert,
): void {
  offerSettings("Camera is off for Frapp", reason, alert);
}
