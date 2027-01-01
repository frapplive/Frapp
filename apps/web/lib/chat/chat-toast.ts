import type { ToastFn } from "@repo/chat-core/chat-client";
import { errorToast } from "@repo/ui/web/toast";
import { toastLine } from "@repo/validation";

/** How web says that something done in chat failed: what, then why. */
export const chatToast: ToastFn = ({ title, description }) => {
  errorToast({ line: toastLine(title, description), track: `chat: ${title}` });
};
