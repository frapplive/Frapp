"use client";

import { useSignedInCard } from "@repo/hooks/signed-in-card";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { useFailureToast } from "@repo/ui/web/failure-toast";
import { NoteBar } from "@repo/ui/web/note-bar";
import { toast } from "@repo/ui/web/toast";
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
  if (!card.note) return null;
  return (
    <div className="fr:mx-pane-pad fr:mt-2">
      <NoteBar
        label={SIGNED_IN_CARD_WORDS.label}
        lines={[card.note]}
        dismiss={{ label: SIGNED_IN_CARD_WORDS.dismiss, onPress: card.close }}
      />
    </div>
  );
}
