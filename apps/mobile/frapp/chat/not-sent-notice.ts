import { useNotSentNotice } from "@repo/hooks/not-sent-notice";
import { dismissToast, errorToast } from "@repo/ui/phone/toast";
import { sendingPhotos } from "@/lib/chat/sending-photos";

/** "Not sent in #general", wherever the member is now (#9543). */
export function NotSentNotice() {
  useNotSentNotice(sendingPhotos, { say: errorToast, dismiss: dismissToast });
  return null;
}
