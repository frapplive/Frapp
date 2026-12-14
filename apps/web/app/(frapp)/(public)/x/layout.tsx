import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { PRIVACY_URL, TERMS_URL } from "@/frapp/legal-links";
import { FrappRoot } from "@/frapp/root/frapp-root";
import { MoveTiming } from "@/frapp/shell/content-marker";
import { HoverWords } from "@/frapp/ui/hover-word";
import { LayerHost } from "@/frapp/ui/layer-host";

/**
 * The new Frapp's pages anyone opens with no account (3G9, #7422; ADR-27):
 * a chapter's interest form at `/f/<slug>`, the withdraw link's page and the
 * bid confirmation. The new tree's own root and stylesheet, as
 * `(frapp)/x/layout.tsx` has, but none of its gates and no shell: a
 * prospect has no session, no chapter and no preview switch. Its own route
 * group inside `(frapp)`, so that layout never wraps these pages while the
 * fence still holds them as the new tree's (`scripts/ui-fence.cjs`).
 *
 * Served at the real addresses only to a browser with the preview cookie
 * (`PUBLIC_ROUTES` in `frapp/preview.js`), so every real prospect keeps
 * today's pages until the flip (#6460); the bid confirmation is served to
 * every browser (`OPEN_ROUTES`, #6561), in this same frame.
 *
 * One phone-width column, since a PNM opens it from a QR code on their own
 * phone; on a laptop it stays a column. The links to the Privacy Policy and
 * Terms close every page (`ifc-recruitment.md` § The public page).
 */
export default function NewFrappPublicLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <FrappRoot account={false}>
      {/* Click to content (#7604). */}
      <MoveTiming />
      {/* What the shell's window gives its pages: a layer for the picker's
          list and the hover words. */}
      <LayerHost>
        <HoverWords>
          <div className="fr:flex fr:min-h-dvh fr:flex-col fr:bg-ground fr:font-sans fr:text-body fr:text-text fr:antialiased">
            <main className="fr:mx-auto fr:flex fr:w-full fr:max-w-dialog fr:flex-1 fr:flex-col fr:px-screen-inset fr:pt-8 fr:pb-8">
              {children}
            </main>
            <footer className="fr:mx-auto fr:flex fr:w-full fr:max-w-dialog fr:items-center fr:gap-4 fr:px-screen-inset fr:pb-8 fr:text-meta fr:text-text-muted">
              <span>Frapp</span>
              <a
                href={PRIVACY_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="fr:text-text-muted fr:underline fr:underline-offset-2 fr:hover:text-text"
              >
                Privacy Policy
              </a>
              <a
                href={TERMS_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="fr:text-text-muted fr:underline fr:underline-offset-2 fr:hover:text-text"
              >
                Terms
              </a>
            </footer>
          </div>
        </HoverWords>
      </LayerHost>
    </FrappRoot>
  );
}
