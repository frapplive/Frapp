import { Redirect } from "expo-router";
import { BARE_ROOM } from "@repo/hooks/start-house";
import { useTermsStep } from "@repo/hooks/use-terms-step";
import { START_WORDS } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { Button } from "../../ui/button";
import { useFailureToast } from "../../ui/failure-toast";
import { useLeaving } from "../leaving";
import { SIGN_IN_FLOW_PATH } from "../paths";
import { Stage } from "../stage";
import { Later, Says, TermsLine } from "../words";

/**
 * The Terms, asked of a member who has not agreed to the current ones (#2302).
 * It stands in place of the app: nothing passes it but agreeing, signing out or
 * deleting the account.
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
        view={BARE_ROOM}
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
        <Later
          label={START_WORDS.signOut}
          held={terms.agreeing || leaving.busy}
          onPress={leaving.out}
        />
        <TermsLine />
      </Stage>
      {leaving.dialog}
    </>
  );
}
