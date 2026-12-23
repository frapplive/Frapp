import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { StandaloneGate } from "@/frapp/gate/standalone-gate";
import { HouseProvider } from "@/frapp/house/house";
import { MoveTiming } from "@/frapp/shell/content-marker";

/**
 * The new Frapp's pages that stand outside the shell: Start a council (3H
 * step 3, #7695), which a founder may reach with no chapter yet, and
 * joining (Cutover 4.2, #6560): `/join`, whose invite shows before sign-in,
 * and `/welcome`, the steps after it; and sign-in. The new tree's own root,
 * as `(shell)/layout.tsx` has, but not its account gate, which sends an
 * account with no space to `/join`, and no shell; a signed-out visit draws
 * with no account read (`StandaloneGate`). Its
 * own route group inside `(frapp)`, so that layout never wraps these pages
 * while the fence still holds them as the new tree's
 * (`scripts/ui-fence.cjs`). Each page draws its own window
 * (`frapp/ui/window.tsx`), as the gate's pages do; the ones on the house
 * share one drawing of it, mounted here so it stays up while the gate reads
 * and from one page to the next.
 */
export default function NewFrappStandaloneLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <HouseProvider>
      <StandaloneGate>
        {/* Click to content (#7604). */}
        <MoveTiming />
        {children}
      </StandaloneGate>
    </HouseProvider>
  );
}
