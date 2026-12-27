"use client";

import { useSignedInCard } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { useFailureToast } from "../ui/failure-toast";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { IconButton } from "../ui/icon-button";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";
import { toast } from "../ui/toast";
import { useSettledAccounts } from "./signed-in-memory";

/**
 * Over a channel's composer once a member has signed in on this browser: a
 * phone of theirs is still signed in, with a way to sign it out from here. The
 * phone's twin is `apps/mobile/frapp/chat/signed-in-card.tsx`, which also says
 * when notifications are off.
 *
 * It reads the devices list and posts nothing to the channel. It goes once it
 * is answered or closed, or the sign-in is days old.
 */
export function SignedInCard() {
  const card = useSignedInCard({
    ...useSettledAccounts(),
    onSignedOut: (label) =>
      toast({
        line: SIGNED_IN_CARD_WORDS.signedOut(label),
        track: "signed-in-card: signed out",
      }),
  });
  useFailureToast(
    card.failed
      ? { line: SIGNED_IN_CARD_WORDS.signOutFailed, retry: true }
      : null,
    { track: "signed-in-card: sign out failed", retry: card.signOutOther },
  );
  if (!card.other) return null;
  return (
    <section
      data-slot="signed-in-card"
      aria-label={SIGNED_IN_CARD_WORDS.label}
      className="fr:mx-pane-pad fr:mt-2 fr:flex fr:min-h-touch fr:flex-wrap fr:items-center fr:gap-x-2.5 fr:rounded-group fr:bg-raised fr:pr-1.5 fr:pl-3.5 fr:text-meta fr:text-text-muted"
    >
      <p className="fr:m-0 fr:flex fr:min-w-0 fr:flex-auto fr:items-center fr:gap-2.5 fr:py-1.5 fr:[&>svg]:size-icon-small fr:[&>svg]:shrink-0">
        <Symbol name="phoneApp" />
        {SIGNED_IN_CARD_WORDS.stillSignedIn(card.other.label)}
      </p>
      {/* Under the words in a narrow pane, in one piece. */}
      <div className="fr:ml-auto fr:flex fr:items-center fr:gap-2.5">
        <button
          type="button"
          {...pressAttributes(
            SIGNED_IN_CARD_WORDS.signOut,
            card.signingOut ? "busy" : undefined,
          )}
          disabled={card.signingOut}
          onClick={card.signOutOther}
          className={cn(
            "fr:min-h-touch fr:shrink-0 fr:cursor-pointer fr:rounded-chip fr:border-0 fr:bg-transparent fr:px-1.5 fr:text-meta fr:font-semibold fr:text-text fr:underline fr:underline-offset-2 fr:disabled:cursor-default fr:disabled:opacity-disabled",
            FOCUS_CLASS,
          )}
        >
          {SIGNED_IN_CARD_WORDS.signOut}
        </button>
        <IconButton
          size="small"
          label={SIGNED_IN_CARD_WORDS.dismiss}
          onClick={card.close}
        >
          <Symbol name="close" />
        </IconButton>
      </div>
    </section>
  );
}
