import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { AppGate } from "@/frapp/gate/app-gate";
import { PreviewGate } from "@/frapp/preview-gate";
import { FrappRoot } from "@/frapp/root/frapp-root";
import { FrappShell } from "@/frapp/shell/frapp-shell";

/**
 * The new Frapp (cutover, #6440). Its pages live under `/x` and are served at
 * their real URLs only to an account previewing it (`frapp/preview.js`,
 * `spec/ui/cutover.md`). Everything under here comes from `frapp/`, never
 * from the current app's components (dependency-cruiser `new-ui-no-legacy`).
 *
 * This layout is the new tree's whole root (#6447): its own stylesheet and
 * reset, its own providers (`FrappRoot`), then the two gates a page sits
 * behind, in the order they depend on each other. The preview switch first,
 * since an account that isn't previewing belongs in the current app; then
 * the account's own standing (a chapter, the Terms, access, the welcome);
 * and only then the shell and the page.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <FrappRoot>
      <PreviewGate>
        <AppGate>
          <FrappShell>{children}</FrappShell>
        </AppGate>
      </PreviewGate>
    </FrappRoot>
  );
}
