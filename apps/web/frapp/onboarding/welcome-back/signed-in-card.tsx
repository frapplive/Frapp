"use client";

import { useState } from "react";
import {
  useSignedInDevices,
  useSignOutDevice,
} from "@repo/hooks/signed-in-devices";
import { useViewerUserId } from "@repo/hooks/use-user";
import { otherSignedInPhone } from "@repo/hooks/welcome-back";
import { SIGNED_IN_CARD_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { IconButton } from "../../ui/icon-button";
import { S } from "../../ui/symbol";
import { toast } from "../../ui/toast";
import { settleSignedInCard, useWelcomeBackMemory } from "./welcome-back-memory";

/**
 * "Signed in on this browser" (Cutover 4.6, #6564; `M-Phone` 5): the card
 * the first channel shows once after Welcome back, the phone's
 * `signed-in-card.tsx`. Client-only: it reads the devices list and posts
 * nothing to the channel. When a phone of the member's is still signed in it
 * names it ("Your iPhone 13 is still signed in.") and offers a plain Sign it
 * out (`useSignOutDevice`), never red, as Settings' Signed-in devices does.
 * Dismissing it, or signing the phone out, settles it for good.
 *
 * It floats over the top of the messages, as the Important line does, and
 * gives way to that line and to a jump.
 */
export function SignedInCard({ hidden }: { hidden: boolean }) {
  const { cardFor } = useWelcomeBackMemory();
  // Nothing is read unless this browser owes someone the card.
  return cardFor ? <OwedCard cardFor={cardFor} hidden={hidden} /> : null;
}

function OwedCard({ cardFor, hidden }: { cardFor: string; hidden: boolean }) {
  const userId = useViewerUserId();
  const owed = userId === cardFor;
  const devices = useSignedInDevices({ enabled: owed });
  const signOut = useSignOutDevice();
  const [failed, setFailed] = useState(false);

  if (!owed || hidden || !devices.data) return null;
  const other = otherSignedInPhone(devices.data);

  return (
    <div className="fr:relative fr:z-sticky">
      <div className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-2 fr:flex fr:justify-center fr:px-pane-pad">
        <section
          data-slot="signed-in-card"
          aria-label={SIGNED_IN_CARD_WORDS.browserTitle}
          className="fr:pointer-events-auto fr:flex fr:w-dialog fr:max-w-full fr:items-start fr:gap-2 fr:rounded-group fr:border fr:border-line fr:bg-float fr:p-3 fr:shadow-bar"
        >
          <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-1">
            <p className="fr:m-0 fr:text-label fr:font-semibold fr:text-text">
              {SIGNED_IN_CARD_WORDS.browserTitle}
            </p>
            <p className="fr:m-0 fr:text-meta fr:text-text-muted">
              {other
                ? SIGNED_IN_CARD_WORDS.stillSignedIn(other.label)
                : SIGNED_IN_CARD_WORDS.plain}
            </p>
            {failed ? (
              <p role="alert" className="fr:m-0 fr:text-meta fr:text-bad">
                {SIGNED_IN_CARD_WORDS.signOutFailed}
              </p>
            ) : null}
            {other ? (
              <div className="fr:mt-1 fr:flex">
                <Button
                  size="small"
                  pending={signOut.isPending}
                  onClick={() => {
                    setFailed(false);
                    signOut.mutate(other.session_id, {
                      onSuccess: () => {
                        toast({
                          line: SIGNED_IN_CARD_WORDS.signedOut(other.label),
                        });
                        settleSignedInCard();
                      },
                      onError: () => setFailed(true),
                    });
                  }}
                >
                  {SIGNED_IN_CARD_WORDS.signOut}
                </Button>
              </div>
            ) : null}
          </div>
          <IconButton
            size="small"
            label={SIGNED_IN_CARD_WORDS.dismiss}
            onClick={settleSignedInCard}
          >
            <S.close aria-hidden="true" />
          </IconButton>
        </section>
      </div>
    </div>
  );
}
