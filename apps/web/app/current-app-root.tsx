"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { ConnectionPill } from "@/components/shared/connection-pill";
import { Toaster } from "@/components/ui/toaster";
import { AppProviders } from "./providers";

/** The route group the new Frapp's pages live in (`spec/ui/cutover.md`). */
export const NEW_FRAPP_GROUP = "(frapp)";

/**
 * The current app's root: its providers, its connection pill and its
 * toaster, for every page but the new Frapp's.
 *
 * The new tree has its own root (`frapp/root/frapp-root.tsx`, #6447) and
 * must draw under nothing of this app's, so this stands aside for it and
 * the root layout above holds only the page's `html`, `body` and typeface.
 * Next has no second root layout short of moving every route of this app
 * into a group, so the two share that one and part ways here, by the route
 * group the page is in. Since the flip (#6460) the old app's pages are
 * gone but for `/`, `/dashboard` and the root's error and not-found pages,
 * which the sweep (#6461) takes with this.
 *
 * This app's stylesheet is not mounted here, because a stylesheet imported
 * by the root would load for the new tree too: each of this app's layouts
 * imports `globals.css` itself.
 *
 * Moving between the two apps is a full page load, so this never swaps one
 * set of providers for the other under a mounted page and never leaves one
 * app's stylesheet loaded under the other. The preview switch reloads, and
 * so does every gate that leaves the new tree. A client navigation can
 * still cross (today's welcome and join pages finish with
 * `router.replace("/chat")`, which a previewing browser is served from the
 * new tree, and any link in either app may name the other's address), so a
 * crossing is caught here: nothing of either app is drawn and the address
 * it reached is loaded afresh (#6447 review).
 */
export function CurrentAppRoot({ children }: { children: ReactNode }) {
  const [group] = useSelectedLayoutSegments();
  const isNew = group === NEW_FRAPP_GROUP;
  // Which app this page load began in; it never changes after mount.
  const [loadedNew] = useState(isNew);
  const crossed = isNew !== loadedNew;
  useEffect(() => {
    if (crossed) window.location.reload();
  }, [crossed]);
  if (crossed) return null;
  if (isNew) return children;
  return (
    <AppProviders>
      {/* Only for routes with no top bar; the bar carries its own. */}
      <ConnectionPill />
      {children}
      <Toaster />
    </AppProviders>
  );
}
