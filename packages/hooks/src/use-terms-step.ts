import { useState } from "react";
import { termsPromptErrorCopy, useAcceptLegalTerms } from "./legal-acceptance";
import { actionFailure, type ActionFailure } from "./use-failure-line";

/**
 * Agreeing to Terms that have changed since this account last did (#2302), on
 * web and the phone alike. Agreeing updates the cached answer, so the app's
 * gate moves the member on by itself.
 *
 * A subpath export (`@repo/hooks/use-terms-step`), like `./founding`.
 */
export function useTermsStep() {
  const accept = useAcceptLegalTerms();
  const [failure, setFailure] = useState<ActionFailure | null>(null);
  // Agreed and waiting for the gate is busy too: a second press would race it.
  const agreeing = accept.isPending || accept.isSuccess;
  async function agree() {
    if (agreeing) return;
    setFailure(null);
    try {
      await accept.mutateAsync();
    } catch (caught) {
      setFailure(actionFailure(caught, termsPromptErrorCopy(caught)));
    }
  }
  return { agreeing, agree: () => void agree(), failure };
}
