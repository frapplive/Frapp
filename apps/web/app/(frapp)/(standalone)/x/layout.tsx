import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { PreviewGate } from "@/frapp/preview-gate";
import { FrappRoot } from "@/frapp/root/frapp-root";

/**
 * The new Frapp's signed-in pages that stand outside the shell (3H step 3,
 * #7695): Start a council, which a founder may reach with no chapter yet.
 * The new tree's own root and the preview switch, as `(frapp)/x/layout.tsx`
 * has, but not its account gate, which sends an account with no space to
 * `/join`, and no shell. Its own route group inside `(frapp)`, so that
 * layout never wraps these pages while the fence still holds them as the
 * new tree's (`scripts/ui-fence.cjs`). Each page draws its own window
 * (`frapp/ui/window.tsx`), as the gate's pages do.
 */
export default function NewFrappStandaloneLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <FrappRoot>
      <PreviewGate>{children}</PreviewGate>
    </FrappRoot>
  );
}
