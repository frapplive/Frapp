import { Platform, Share } from "react-native";
import { failureLine } from "@repo/hooks/error-copy";
import { errorToast } from "@repo/ui/phone/toast";

/** Opens the phone's share sheet on a link, or says why it couldn't. */
export function shareLink(url: string, failed: string): void {
  // iOS shares `url` as the link; Android only sends `message`. Both at once
  // would send the link twice on iOS.
  void Share.share(Platform.OS === "ios" ? { url } : { message: url }).catch(
    (error: unknown) => errorToast({ line: failureLine(error, failed) }),
  );
}
