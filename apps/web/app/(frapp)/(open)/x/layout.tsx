import type { ReactNode } from "react";
import "@/frapp/frapp.css";
import { StandaloneGate } from "@/frapp/gate/standalone-gate";

/**
 * The new Frapp's pages served to every browser, preview switch or not
 * (`OPEN_ROUTES` in `frapp/preview.js`): the bid page at `/bid` (Cutover
 * 4.3, #6561), which the API emails to real prospects and today's app has
 * no page for. As `(standalone)` draws them, outside the shell, but signed
 * in it never asks the switch: a member without it would otherwise be sent
 * to the same address in today's app, where nothing answers. Its own route
 * group inside `(frapp)`, so the fence still holds these pages as the new
 * tree's (`scripts/ui-fence.cjs`). Each page draws its own window.
 */
export default function NewFrappOpenLayout({
  children,
}: {
  children: ReactNode;
}) {
  return <StandaloneGate preview={false}>{children}</StandaloneGate>;
}
