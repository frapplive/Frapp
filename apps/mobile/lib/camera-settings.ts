import { Alert, Linking } from "react-native";

/**
 * The camera is off for Frapp and the OS won't ask again (#6464): say so, and
 * offer Settings, the only place it can be turned back on. The platform alert
 * with Cancel and the verb, as WhatsApp and Instagram answer a denied camera.
 * iOS restarts the app when the permission changes there, so nothing waits
 * on the way back.
 */
export function offerCameraSettings(
  reason: string,
  alert: typeof Alert.alert = Alert.alert,
): void {
  alert("Camera is off for Frapp", reason, [
    { text: "Cancel", style: "cancel" },
    {
      text: "Open Settings",
      onPress: () => void Linking.openSettings().catch(() => undefined),
    },
  ]);
}
