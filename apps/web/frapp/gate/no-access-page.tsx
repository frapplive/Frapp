"use client";

import { useState } from "react";
import {
  NO_ACCESS_WORDS,
  SHELL_WORDS,
  TERMS_PROMPT_COPY,
} from "@repo/validation";
import { Button } from "../ui/button";
import { S } from "../ui/symbol";
import { GateFrame } from "./gate-frame";
import { useLeaveAccount } from "./use-leave-account";

/**
 * A member whose roles grant nothing in their only chapter (#3236), in the
 * new look: it stands in place of the app, as the phone's gate draws it
 * (`apps/mobile/frapp/gate/app-gate.tsx`), in the same words. A fact, one
 * way to look again, since a role may have been given since, and Sign out
 * (Cutover 4, #6459; `spec/ui/cutover.md` § The new tree's gate). Check again reads
 * the member's permissions again, and the gate opens the app as soon as
 * they grant something.
 */
export function NoAccessPage({
  checking,
  onCheckAgain,
}: {
  /** The permissions are being read again: Check again dims in place. */
  checking: boolean;
  onCheckAgain: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const leave = useLeaveAccount({
    onFailed: () => setError(TERMS_PROMPT_COPY.signOutFailed),
  });

  return (
    <GateFrame label={NO_ACCESS_WORDS.title}>
      <header className="fr:flex fr:flex-col fr:gap-2">
        <h1 className="fr:text-heading fr:font-semibold">
          {NO_ACCESS_WORDS.title}
        </h1>
        <p className="fr:text-body fr:text-text-muted">
          {NO_ACCESS_WORDS.line}
        </p>
      </header>
      {error ? (
        <p role="alert" className="fr:text-label fr:text-bad">
          {error}
        </p>
      ) : null}
      <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
        <Button
          pending={leave.leaving === "sign-out"}
          onClick={() => {
            setError(null);
            void leave.signOut();
          }}
        >
          <S.leave aria-hidden="true" className="fr:size-icon-small" />
          {SHELL_WORDS.signOut}
        </Button>
        <Button
          variant="main"
          pending={checking}
          disabled={leave.leaving !== null}
          onClick={() => {
            setError(null);
            onCheckAgain();
          }}
        >
          {NO_ACCESS_WORDS.again}
        </Button>
      </div>
    </GateFrame>
  );
}
