import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { StandaloneGate } from "@/frapp/gate/standalone-gate";

/**
 * The pages an emailed link opens: a prospect's bid at `/bid` (Cutover 4.3,
 * #6561), the Frapp team's `/council-review` (#8756) and what a council
 * shares with its school, `/school` (#8827). Outside the shell,
 * as `(standalone)` draws its pages, but not signed in by the proxy, since
 * each page asks for a sign-in itself when it needs one. Its own route group
 * inside `(frapp)`, so the fence still holds it as the new tree's
 * (`scripts/ui-fence.cjs`). Each page draws its own window.
 */
export default function NewFrappOpenLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <StandaloneGate>{children}</StandaloneGate>;
}
