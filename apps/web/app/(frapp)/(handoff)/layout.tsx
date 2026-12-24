import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { HouseProvider } from "@/frapp/house/house";
import { FrappRoot } from "@/frapp/root/frapp-root";
import { MoveTiming } from "@/frapp/shell/content-marker";

/**
 * The new Frapp's page a desktop app's Google or Apple sign-in ends on in
 * the browser (`/desktop-sign-in`, #4841): it hands the code to the app and
 * reads nothing of an account. So no gate and no account read, unlike
 * `(standalone)`: a browser that happens to hold a web session would
 * otherwise wait on an account read before the app opens, and a
 * revoked session's 401 would send the tab to sign-in with the code. The
 * new tree's own root and stylesheet only. Its own route group inside
 * `(frapp)`, so the fence still holds it as the new tree's
 * (`scripts/ui-fence.cjs`). The page draws its own window.
 */
export default function NewFrappHandoffLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <HouseProvider>
      <FrappRoot account={false}>
        {/* Click to content (#7604). */}
        <MoveTiming />
        {children}
      </FrappRoot>
    </HouseProvider>
  );
}
