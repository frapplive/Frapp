import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { AppGate } from "@/frapp/gate/app-gate";
import { NewFrappPrefetch } from "@/frapp/new-frapp-prefetch";
import { FrappRoot } from "@/frapp/root/frapp-root";
import { openEntry } from "@/frapp/shell/bell";
import { FrappShell } from "@/frapp/shell/frapp-shell";
import { PageMovesProvider } from "@/frapp/shell/page-views";
import { frameCopyScript } from "@/lib/shell-cache/frame-copy";
import { DesktopRuntime } from "@/lib/desktop/desktop-runtime";

/**
 * The new Frapp's shell (cutover, #6440; `spec/ui/cutover.md`): every page
 * a member reaches inside the app. Everything under here comes from
 * `frapp/`, never from the old app's components (dependency-cruiser
 * `new-ui-no-legacy`).
 *
 * This layout is the new tree's whole root (#6447): its own stylesheet and
 * reset, its own providers (`FrappRoot`), then the gate a page sits behind,
 * the account's own standing (a chapter, the Terms, access, the welcome),
 * and only then the shell and the page. Its own route group inside
 * `(frapp)`, so it never wraps the pages outside the shell.
 *
 * `NewFrappPrefetch` mounts beside the gate so the account-gate reads and
 * (when a chapter is active) the shell reads all enter the first 12 ms
 * bootstrap batch window together. Until the gate opens, the server and the
 * browser both draw the app's empty frame (`AppFrame`).
 *
 * The desktop app's runtime (#6723: the icon's count and dot, system
 * notifications, update reports, the install record) sits beside the
 * account gate, not under it, as it sits beside today's gates: it keeps
 * counting and notifying while the Terms page or the chapter picker is up,
 * and stays mounted through a chapter switch's hold. Its clicks open what the
 * new bell's entry opens (`openEntry`), never today's addresses. It runs
 * nothing in a browser.
 */
export default function NewFrappLayout({ children }: { children: ReactNode }) {
  return (
    <FrappRoot>
      {/* First, so the frame below it is painted with this browser's own
          rows, colour and density (`frame-copy.ts`). */}
      <script dangerouslySetInnerHTML={{ __html: frameCopyScript() }} />
      <NewFrappPrefetch />
      <PageMovesProvider>
        <DesktopRuntime openRow={openEntry} />
        <AppGate>
          <FrappShell>{children}</FrappShell>
        </AppGate>
      </PageMovesProvider>
    </FrappRoot>
  );
}
