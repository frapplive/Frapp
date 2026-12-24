import { DIRECTORY_WORDS as WORDS, type Directory } from "@repo/hooks";
import { emailsCopiedLine } from "@repo/hooks/directory-emails";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { useCopying } from "../ui/copy";
import { IconButton } from "../ui/button";
import { errorToast, toast } from "../ui/toast";

/**
 * Copy emails (#8922), Alumni's one header action for the exec board: the
 * address of everyone the screen shows, filters and search included. The copy
 * symbol, since the words would cut the title on a small phone and an
 * envelope would promise writing one. It turns into a check, and the toast
 * says how many and who was left out. Web's twin: `apps/web/frapp/directory/copy-emails-button.tsx`.
 */
export function CopyEmailsButton({ emails }: { emails: Directory["emails"] }) {
  const copying = useCopying();
  const copied = copying.shownFor("emails") === "copied";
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
    <IconButton
      surface="glass"
      symbol={copied ? "check" : "copy"}
      label={copied ? COPY_STATE_WORDS.copied : WORDS.copyEmails}
      track={WORDS.copyEmails}
      disabled={emails.coming || emails.count === 0}
      onPress={() => void copy()}
    />
  );
}
