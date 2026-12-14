"use client";

import { LogOut, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { termsPromptErrorCopy, useAcceptLegalTerms } from "@repo/hooks";
import {
  DELETE_ACCOUNT_WORDS,
  LEGAL_ACCEPTANCE_LABEL,
  TERMS_PROMPT_COPY,
  moreLabel,
} from "@repo/validation";
import { PRIVACY_URL, TERMS_URL } from "../legal-links";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { FOCUS_CLASS } from "../ui/focus";
import { MoreMenu } from "../ui/menu";
import { cn } from "../ui/cn";
import { GateFrame } from "./gate-frame";
import { useLeaveAccount } from "./use-leave-account";

const TERMS = "Terms of Service";
const PRIVACY = "Privacy Policy";

/**
 * The owner-approved sentence (`LEGAL_ACCEPTANCE_LABEL`) cut around its two
 * document names, so each can be a link without the wording being typed a
 * second time. `null` if the sentence ever stops naming both, in that order:
 * it is then shown whole, with no links, and the spec beside this fails.
 */
export function splitAcceptanceLabel(
  label: string = LEGAL_ACCEPTANCE_LABEL,
): [string, string, string] | null {
  const termsAt = label.indexOf(TERMS);
  const privacyAt = label.indexOf(PRIVACY);
  if (termsAt < 0 || privacyAt < termsAt + TERMS.length) return null;
  return [
    label.slice(0, termsAt),
    label.slice(termsAt + TERMS.length, privacyAt),
    label.slice(privacyAt + PRIVACY.length),
  ];
}

const DOCUMENT_LINK_CLASS =
  "fr:rounded-mark fr:font-semibold fr:text-accent-text fr:underline-offset-2 fr:hover:underline";

function DocumentLink({ href, children }: { href: string; children: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(DOCUMENT_LINK_CLASS, FOCUS_CLASS)}
    >
      {children}
    </a>
  );
}

/**
 * The Terms checkbox's words: the owner-approved sentence with its two
 * documents as links. Every create that asks for the Terms draws it (the
 * Terms page, Start a council #7695).
 */
export function AcceptanceLabel() {
  const parts = splitAcceptanceLabel();
  return parts ? (
    <>
      {parts[0]}
      <DocumentLink href={TERMS_URL}>{TERMS}</DocumentLink>
      {parts[1]}
      <DocumentLink href={PRIVACY_URL}>{PRIVACY}</DocumentLink>
      {parts[2]}
    </>
  ) : (
    LEGAL_ACCEPTANCE_LABEL
  );
}

/**
 * The Terms, asked of a member who has not agreed to the current ones
 * (#2302), in the new look. It stands in place of the app: nothing behind it
 * is drawn, and nothing dismisses it but agreeing, signing out or deleting
 * the account.
 *
 * The words are the ones the current prompt shows, from `@repo/validation`.
 * What differs is how it is drawn, by the principles: the one main action
 * is greyed until the box is ticked and says why (13), buttons are sized to
 * their words (12), and deleting the account, done once if ever, sits in
 * the "..." menu, last and red (11, 15).
 */
export function TermsPage() {
  const acceptTerms = useAcceptLegalTerms();
  const [accepted, setAccepted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const leave = useLeaveAccount({
    onFailed: (line, signOutFailed) =>
      setError(signOutFailed ? TERMS_PROMPT_COPY.signOutFailed : line),
  });
  // Agreed and waiting for the gate to open counts as busy too: the page is
  // about to go, and a second press would only race it.
  const agreeing = acceptTerms.isPending || acceptTerms.isSuccess;
  const busy = agreeing || leave.leaving !== null;

  async function agree(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accepted || busy) return;
    setError(null);
    try {
      await acceptTerms.mutateAsync();
    } catch (caught) {
      setError(termsPromptErrorCopy(caught));
    }
  }

  return (
    <GateFrame label={TERMS_PROMPT_COPY.title}>
      <header className="fr:flex fr:items-start fr:gap-3">
        <div className="fr:flex fr:min-w-0 fr:flex-1 fr:flex-col fr:gap-2">
          <h1 className="fr:text-heading fr:font-semibold">
            {TERMS_PROMPT_COPY.title}
          </h1>
          <p className="fr:text-body fr:text-text-muted">
            {TERMS_PROMPT_COPY.body}
          </p>
        </div>
        <MoreMenu
          label={moreLabel("your account")}
          size="small"
          entries={[
            {
              label: DELETE_ACCOUNT_WORDS.action,
              icon: <Trash2 aria-hidden="true" />,
              danger: true,
              disabled: busy,
              onSelect: () => {
                setError(null);
                leave.askToDelete();
              },
            },
          ]}
        />
      </header>
      <form className="fr:flex fr:flex-col fr:gap-5" onSubmit={agree}>
        <Checkbox
          checked={accepted}
          disabled={busy}
          onCheckedChange={(next) => {
            setAccepted(next);
            setError(null);
          }}
        >
          <AcceptanceLabel />
        </Checkbox>
        {error ? (
          <p role="alert" className="fr:text-label fr:text-bad">
            {error}
          </p>
        ) : null}
        <div className="fr:flex fr:items-center fr:justify-end fr:gap-2">
          <Button
            pending={leave.leaving === "sign-out"}
            disabled={busy && leave.leaving !== "sign-out"}
            onClick={() => {
              setError(null);
              void leave.signOut();
            }}
          >
            <LogOut aria-hidden="true" className="fr:size-icon-small" />
            {TERMS_PROMPT_COPY.signOut}
          </Button>
          <Button
            type="submit"
            variant="main"
            pending={agreeing}
            disabled={leave.leaving !== null}
            unmet={accepted ? null : TERMS_PROMPT_COPY.untickedWord}
          >
            {TERMS_PROMPT_COPY.cta}
          </Button>
        </div>
      </form>
      {leave.confirmDialog}
    </GateFrame>
  );
}
