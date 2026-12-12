import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { AppGate } from "@/frapp/gate/app-gate";
import { NewFrappPrefetch } from "@/frapp/new-frapp-prefetch";
import { PreviewGate } from "@/frapp/preview-gate";
import { FrappRoot } from "@/frapp/root/frapp-root";
import { entryAddress } from "@/frapp/shell/bell";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { DesktopRuntime } from "@/lib/desktop/desktop-runtime";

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
 *
 * `NewFrappPrefetch` mounts beside `PreviewGate` so the preview check, the
 * account-gate reads, and (when a chapter is active) the shell reads all
 * enter the first 12 ms bootstrap batch window together, without rendering
 * any DOM before both gates open.
 *
 * The desktop app's runtime (#6723: the icon's count and dot, system
 * notifications, update reports, the install record) sits beside the
 * account gate, not under it, as it sits beside today's gates: it keeps
 * counting and notifying while the Terms page or the chapter picker is up,
 * and stays mounted through a chapter switch's hold. Its clicks open what the
 * new bell's entry opens (`entryAddress`), never today's addresses. It runs
 * nothing in a browser.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <FrappRoot>
      <NewFrappPrefetch />
      <PreviewGate>
        <DesktopRuntime linkFor={entryAddress} />
        <AppGate>
          <FrappShell>{children}</FrappShell>
        </AppGate>
      </PreviewGate>
    </FrappRoot>
  );
}
