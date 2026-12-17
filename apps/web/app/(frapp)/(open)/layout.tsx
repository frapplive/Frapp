import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { StandaloneGate } from "@/frapp/gate/standalone-gate";

/**
 * The bid page at `/bid` (Cutover 4.3, #6561), which the API emails to
 * prospects: outside the shell, as `(standalone)` draws its pages, but not
 * signed in by the proxy, since the page asks for a sign-in itself when it
 * needs one. Its own route group inside `(frapp)`, so the fence still holds
 * it as the new tree's (`scripts/ui-fence.cjs`). The page draws its own
 * window.
 */
export default function NewFrappOpenLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <StandaloneGate>{children}</StandaloneGate>;
}
