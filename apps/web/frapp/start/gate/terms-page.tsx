"use client";

import { useTermsStep } from "@repo/hooks/use-terms-step";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { useLeaving } from "../leaving";
import { Stage } from "../stage";
import { Says, TermsLine } from "../words";
import { useOwnEmail } from "./own-email";

/**
 * The Terms, asked of a member who has not agreed to the current ones (#2302),
 * the web's twin of the phone's `frapp/start/gate/terms-step.tsx`. The app's
 * gate draws it in place of the app: nothing passes it but agreeing, or
 * signing out or deleting the account from the corner, and agreeing moves the
 * gate on by itself.
 */
export function TermsPage() {
  const terms = useTermsStep();
  const leaving = useLeaving(useOwnEmail());
  useFailureToast(terms.failure, {
    track: "terms-page: agree failed",
    retry: terms.agree,
  });
  return (
    <Stage
      step="terms"
      label={START_WORDS.termsTitle}
      view={FRAPP_HOUSE}
      menu={leaving.menu}
      layers={leaving.dialog}
    >
      <Says title={START_WORDS.termsTitle} />
      <Button
        variant="main"
        className="fr:w-full"
        pending={terms.agreeing || leaving.busy}
        onClick={terms.agree}
      >
        {START_WORDS.agree}
      </Button>
      <TermsLine />
    </Stage>
  );
}
