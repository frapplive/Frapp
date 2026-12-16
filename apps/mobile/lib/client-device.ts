import * as Device from "expo-device";
import { Platform } from "react-native";

/**
 * The `X-Client-Device` value (#6564): this phone's model as the system names
 * it ("iPhone 17", "Pixel 9"), so Signed-in devices can say which phone a
 * session is. The model only, never the name the owner gave the phone
 * (`Device.deviceName`, "Sam's iPhone"), which is personal. Omitted off iOS
 * and Android, and when the system reports no model.
 */
export function readClientDevice(): string | undefined {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return undefined;
  const model = Device.modelName?.trim();
  return model ? model.slice(0, 60) : undefined;
}
