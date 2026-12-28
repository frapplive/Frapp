import { Redirect } from "expo-router";
import { useTermsStep } from "@repo/hooks/use-terms-step";
import { FRAPP_HOUSE } from "@repo/house-scene/view";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { Button } from "@repo/ui/phone/button";
import { useFailureToast } from "@repo/ui/phone/failure-toast";
import { useLeaving } from "../leaving";
import { SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { Says, TermsLine } from "../words";

/**
 * The Terms, asked of a member who has not agreed to the current ones (#2302).
 * It stands in place of the app: nothing passes it but agreeing, or signing out
 * or deleting the account from the corner.
 */
export function TermsStep() {
  const { status } = useAuthSession();
  const terms = useTermsStep();
  const leaving = useLeaving();
  useFailureToast(terms.failure, {
    track: "terms: agree failed",
    retry: terms.agree,
  });
  if (status === "unauthenticated")
    return <Redirect href={SIGN_IN_FLOW_PATH} />;
  return (
    <>
      <Stage
        step="terms"
        label={START_WORDS.termsTitle}
        view={FRAPP_HOUSE}
        menu={leaving.menu}
      >
        <Says title={START_WORDS.termsTitle} />
        <Button
          wide
          variant="main"
          label={START_WORDS.agree}
          pending={terms.agreeing || leaving.busy}
          onPress={terms.agree}
        />
        <TermsLine />
      </Stage>
      {leaving.dialog}
    </>
  );
}
