"use client";

import { useNotSentNotice } from "@repo/hooks/not-sent-notice";
import { errorToast } from "@repo/ui/web/toast";
import { sendingFiles } from "@/lib/chat/sending-files";

/** "Not sent in #general", wherever the member is now (#9543). */
export function NotSentNotice() {
  useNotSentNotice(sendingFiles, errorToast);
  return null;
}
