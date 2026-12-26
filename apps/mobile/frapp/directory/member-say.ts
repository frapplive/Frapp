import type { MemberPageSay } from "@repo/hooks/member-page";
import { errorCopy } from "@repo/hooks/error-copy";
import { tellAs, toastLine } from "../ui/toast";

/** How a member's page says what a write did: a toast, its title then why. */
export const MEMBER_SAY: MemberPageSay = {
  toast: tellAs("member-screen: line"),
  failedLine: (title, error) => toastLine(title, errorCopy(error)),
};
