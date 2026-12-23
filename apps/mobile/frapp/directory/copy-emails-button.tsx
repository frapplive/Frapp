import { DIRECTORY_WORDS as WORDS, type Directory } from "@repo/hooks";
import { emailsCopiedLine } from "@repo/hooks/directory-emails";
import { useCopying } from "../ui/copy";
import { CopyWordsButton } from "../ui/copy-button";
import { errorToast, toast } from "../ui/toast";

/**
 * Copy emails (#8922), Alumni's one header action for the exec board: the
 * address of everyone the screen shows, filters and search included. In
 * words, where Invite is on Members, since an envelope would promise writing
 * one. The button says Copied, and the toast says how many and who was left
 * out. Web's twin: `apps/web/frapp/directory/copy-emails-button.tsx`.
 */
export function CopyEmailsButton({ emails }: { emails: Directory["emails"] }) {
  const copying = useCopying();
  const copy = async () => {
    const took = await copying.copy(
      "emails",
      () => emails.text,
      WORDS.copyEmails,
      { count: emails.count, left_out: emails.hidden + emails.missing },
    );
    if (took) {
      toast({ line: emailsCopiedLine(emails), track: "copy-emails: done" });
    } else {
      errorToast({
        line: WORDS.copyEmailsFailed,
        track: "copy-emails: failed",
      });
    }
  };
  return (
    <CopyWordsButton
      label={WORDS.copyEmails}
      size="large"
      shown={copying.shownFor("emails")}
      onCopy={() => void copy()}
      pending={emails.coming}
      unmet={!emails.coming && emails.count === 0 ? WORDS.noEmails : null}
    />
  );
}
