"use client";

import {
  COPY_EMAILS_WORDS as WORDS,
  emailsCopiedLine,
  emailsCopyFacts,
  type EmailsToCopy,
} from "@repo/hooks/copy-emails";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import { useCopying } from "./copy";
import { CopyWordsButton } from "./copy-button";
import { IconButton } from "./icon-button";
import { usePaneHeaderFold } from "./narrow";
import { S } from "./symbol";
import { errorToast, toast } from "./toast";

/**
 * Copy emails: the address of everyone the page shows, filters and search
 * included. Alumni's one header action (#8922), and a council's Officers'
 * (#8921). The button says Copied, as every worded copy does, and the toast says how many
 * and who was left out, which the button has no room for. In a tight header it
 * is the copy symbol alone. The phone's is its page's button in the bar
 * (`apps/mobile/frapp/ui/copy-emails.ts`).
 */
export function CopyEmailsButton({
  emails,
}: {
  /** `coming` while who the page shows is still being read. */
  emails: EmailsToCopy & { coming: boolean };
}) {
  const copying = useCopying();
  const tight = usePaneHeaderFold() === "tight";
  const shown = copying.shownFor(emails.text);
  const copy = async () => {
    const took = await copying.copy(
      // Another list is another copy, so Copied goes with the one it was for.
      emails.text,
      () => emails.text,
      WORDS.copy,
      emailsCopyFacts(emails),
    );
    if (took)
      toast({ line: emailsCopiedLine(emails), track: "copy-emails: done" });
    else
      errorToast({
        line: WORDS.failed,
        track: "copy-emails: failed",
      });
  };
  if (tight) {
    const copied = shown === "copied";
    return (
      <>
        <IconButton
          surface="filled"
          label={copied ? COPY_STATE_WORDS.copied : WORDS.copy}
          track={WORDS.copy}
          disabled={emails.coming || emails.count === 0}
          onClick={() => void copy()}
        >
          {copied ? (
            <S.check aria-hidden="true" />
          ) : (
            <S.copy aria-hidden="true" />
          )}
        </IconButton>
        <span role="status" className="fr:sr-only">
          {shown ? COPY_STATE_WORDS[shown] : ""}
        </span>
      </>
    );
  }
  return (
    <CopyWordsButton
      label={WORDS.copy}
      shown={shown}
      onCopy={() => void copy()}
      pending={emails.coming}
      unmet={!emails.coming && emails.count === 0 ? WORDS.none : null}
    />
  );
}
