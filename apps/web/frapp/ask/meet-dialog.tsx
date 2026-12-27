"use client";

import { useState, type ReactNode } from "react";
import { useFrappAiChoice, failureLine } from "@repo/hooks";
import { useAiConsentPrompt } from "@repo/hooks/ai-consent-prompt";
import { FRAPP_AI_COPY, joinNames } from "@repo/validation";
import { PRIVACY_URL } from "../legal-links";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import {
  actionFailure,
  useFailureToast,
  type ActionFailure,
} from "../ui/failure-toast";
import { FOCUS_CLASS } from "@repo/ui/web/focus";
import { Symbol } from "@repo/ui/web/symbol";

/**
 * Meet Frapp Intelligence in the new app (R15Ask, "The first time"): the one
 * place a member turns it on (`spec/behavior/ai.md` § Consent). Its words
 * are the app's legal copy (`FRAPP_AI_COPY`), never the board's: what it
 * does in two lines, one line naming the companies and saying Continue
 * confirms you're 18 or older and turns it on, and the privacy policy.
 * Continue is the main button; Not now is quiet. Closing it is not an
 * answer: the next question asks again.
 */
function MeetDialog({
  open,
  onAnswered,
  onDismiss,
}: {
  open: boolean;
  /** The server has the answer: true for Continue. */
  onAnswered: (on: boolean) => void;
  /** Closed without answering: Escape or a click outside. */
  onDismiss: () => void;
}) {
  const choice = useFrappAiChoice();
  const [failure, setFailure] = useState<
    (ActionFailure & { on: boolean }) | null
  >(null);
  const [pending, setPending] = useState<"on" | "off" | null>(null);
  // Each opening starts clean: a save that failed last time isn't news now.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    setFailure(null);
  }

  async function submit(on: boolean) {
    if (pending !== null) return;
    setFailure(null);
    setPending(on ? "on" : "off");
    try {
      if (on) await choice.turnOn();
      else await choice.notNow();
      onAnswered(on);
    } catch (error) {
      setFailure({
        ...actionFailure(error, failureLine(error, FRAPP_AI_COPY.saveFailed)),
        on,
      });
    } finally {
      setPending(null);
    }
  }
  useFailureToast(failure, {
    track: "Meet Frapp Intelligence: save failed",
    retry: () => {
      if (failure) void submit(failure.on);
    },
  });

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && pending === null) onDismiss();
      }}
      title={FRAPP_AI_COPY.title}
      actions={
        <>
          <Button
            variant="quiet"
            pending={pending === "off"}
            onClick={() => void submit(false)}
          >
            {FRAPP_AI_COPY.notNow}
          </Button>
          <Button
            variant="main"
            pending={pending === "on"}
            onClick={() => void submit(true)}
          >
            {FRAPP_AI_COPY.continue}
          </Button>
        </>
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-3.5">
        <ul className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:gap-2.5 fr:p-0">
          {FRAPP_AI_COPY.points.map((point) => (
            <li
              key={point.key}
              className="fr:flex fr:items-start fr:gap-2.5 fr:text-label fr:text-text"
            >
              <Symbol
                name="check"
                size="small"
                className="fr:mt-0.5 fr:text-accent-text"
              />
              {point.text}
            </li>
          ))}
        </ul>
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {FRAPP_AI_COPY.disclosure(joinNames(choice.providers))}{" "}
          <a
            href={PRIVACY_URL}
            target="_blank"
            rel="noreferrer"
            className={cn(
              "fr:rounded-chip fr:font-semibold fr:text-text fr:underline fr:underline-offset-2",
              FOCUS_CLASS,
            )}
          >
            {FRAPP_AI_COPY.privacyLink}
          </a>
        </p>
        {/* Every thread is kept (#7369, #8548), so it says so here. */}
        <p className="fr:m-0 fr:text-meta fr:text-text-muted">
          {FRAPP_AI_COPY.history}
        </p>
      </div>
    </Dialog>
  );
}

/**
 * For Ask's field: `await ensureConsent()` before a question is sent, and
 * render `consentDialog` once (`useAiConsentPrompt` holds the promise).
 * The question is already in the thread, so the dialog opens over the
 * words it is about (R15Ask). The server checks again on every question.
 */
export function useMeetGate(): {
  ensureConsent: () => Promise<boolean>;
  consentDialog: ReactNode;
  /** The question is on screen, so another dialog steps aside for it. */
  asking: boolean;
} {
  const choice = useFrappAiChoice();
  const { ensureConsent, asking, answer } = useAiConsentPrompt(
    choice.readConsent,
  );
  const consentDialog = choice.consent ? (
    <MeetDialog
      open={asking}
      onAnswered={answer}
      onDismiss={() => answer(false)}
    />
  ) : null;
  return { ensureConsent, consentDialog, asking: asking && !!choice.consent };
}
