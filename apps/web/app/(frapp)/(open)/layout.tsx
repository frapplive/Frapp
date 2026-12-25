import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { StandaloneGate } from "@/frapp/gate/standalone-gate";
import { MoveTiming } from "@/frapp/shell/content-marker";

/**
 * The pages an emailed link opens: the Frapp team's `/council-review` (#8756)
 * and what a council shares with its school, `/school` (#8827). Outside the
 * shell, as `(standalone)` draws its pages, but not signed in by the proxy,
 * since each page asks for a sign-in itself, at Frapp's house, when it needs
 * one. Its own route group inside `(frapp)`, so the fence still holds it as the new tree's
 * (`scripts/ui-fence.cjs`). Each page draws its own window.
 */
export default function NewFrappOpenLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <StandaloneGate>
      {/* Click to content (#7604). */}
      <MoveTiming />
      {children}
    </StandaloneGate>
  );
}
