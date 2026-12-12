import { JoinLayout } from "@/frapp/onboarding/join/join-layout";

/**
 * Joining in the new Frapp on the phone (Cutover 4.2, #6560): outside the
 * new Frapp's shell and its gate, inside `(auth)`, so an invite's house
 * shows before sign-in. Today's `/join` and `/welcome` hand a previewer
 * here (`app/(auth)/_layout.tsx`).
 */
export default function NewFrappJoinLayout() {
  return <JoinLayout />;
}
