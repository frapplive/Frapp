import {
  COPY_EMAILS_WORDS as WORDS,
  emailsCopiedLine,
  emailsCopyFacts,
  type EmailsToCopy,
} from "@repo/hooks/copy-emails";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import type { BarMain } from "@repo/ui/phone/bar-main";
import { errorToast, toast } from "@repo/ui/phone/toast";
import { useCopying } from "@repo/ui/phone/copy";

/**
 * Copy emails: the address of everyone the page shows, filters and search
 * included, or `null` when nobody has one. Alumni's one action in the bar
 * (#8922), and a council's Officers' (#8921). The copy symbol, since an
 * envelope would promise writing one. It turns into a check, and the toast
 * says how many and who was left out. Web's twin: `apps/web/frapp/ui/copy-emails-button.tsx`.
 */
export function useCopyEmails(
  /** `coming` while who the page shows is still being read. */
  emails: EmailsToCopy & { coming: boolean },
): BarMain | null {
  const copying = useCopying();
  const copied = copying.shownFor(emails.text) === "copied";
  const copy = async () => {
    const took = await copying.copy(
      // Another list is another copy, so Copied goes with the one it was for.
      emails.text,
      () => emails.text,
      WORDS.copy,
      emailsCopyFacts(emails),
    );
    if (took) {
      toast({ line: emailsCopiedLine(emails), track: "copy-emails: done" });
    } else {
      errorToast({
        line: WORDS.failed,
        track: "copy-emails: failed",
      });
    }
  };
  if (!emails.coming && emails.count === 0) return null;
  return {
    symbol: copied ? "check" : "copy",
    label: copied ? COPY_STATE_WORDS.copied : WORDS.copy,
    track: WORDS.copy,
    pending: emails.coming,
    onPress: () => void copy(),
  };
}
