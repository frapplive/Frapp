import { TermsScreen } from "@/frapp/gate/terms-screen";

/**
 * `/x/terms`: the Terms prompt in the new Frapp (Cutover 4.6, #6564), for
 * a member who hasn't agreed to the current Terms. Today's `/terms` hands
 * the new look here (`app/(auth)/_layout.tsx`).
 */
export default function NewFrappTerms() {
  return <TermsScreen />;
}
