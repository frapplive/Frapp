"use client";

import { EmailCodeStep } from "@/components/auth/email-code-step";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * "Confirm your email": the code box a new password account sees between
 * creating itself and signing in (#6134). Hosted projects require the
 * address to be confirmed (#3776), so a web sign-up never comes back with a
 * session; the code from the Confirm signup email gives it one here, and the
 * member carries on in this tab (`onConfirmed`).
 *
 * It replaced "Check your email" with a link (2026-11-09, #3831), which
 * itself replaced a toast and a bounce to the sign-in form. That link could
 * confirm the address in another browser and sign nobody in; a code is
 * typed where it was asked for, on whichever device the email is read.
 *
 * Both the sign-up screen and the sign-in screen (on `email_not_confirmed`)
 * render it. The sign-in screen can't know when the last email went out, so
 * it says where the code came from (`lead`) and offers Send a new code at
 * once; a refusal inside the minute starts the count.
 */
export function CheckEmail({
  email,
  screen,
  lead,
  initialCooldownSeconds,
  backLabel,
  onBack,
  onConfirmed,
}: {
  email: string;
  /** The route, for the auth-failure report. */
  screen: string;
  /** Overrides the sent line (the sign-in screen's unconfirmed address). */
  lead?: string;
  /**
   * Seconds before Send a new code is offered: `EMAIL_RESEND_COOLDOWN_SECONDS`
   * right after an email went out, GoTrue's own remaining seconds (at least 1) when
   * it refused a send inside the minute, else 0.
   */
  initialCooldownSeconds: number;
  backLabel: string;
  onBack: () => void;
  /** This browser holds a session: the account is confirmed and signed in. */
  onConfirmed: () => void;
}) {
  return (
    <EmailCodeStep
      email={email}
      idPrefix="confirm"
      screen={screen}
      lead={lead}
      initialCooldownSeconds={initialCooldownSeconds}
      resend={async () => {
        const supabase = createSupabaseBrowserClient();
        const { error } = await supabase.auth.resend({
          type: "signup",
          email: email.trim(),
        });
        if (error) throw error;
      }}
      resendFlow="confirmation_resend"
      onVerified={onConfirmed}
      backLabel={backLabel}
      onBack={onBack}
    />
  );
}
