import type { ReactNode } from "react";
import { useGateOpen } from "@repo/hooks/kept-gate";
import { LoadingScreen } from "../shell/loading-screen";

/**
 * The routes that draw themselves from what the phone kept while the access
 * check is still out (#8691): the Chat and Calendar tabs and a channel, whose
 * rows are kept (web's `drawsBeforeCheck`), and the tabs' own route, which
 * holds two of them.
 */
const DRAWS_BEFORE_CHECK: ReadonlySet<string> = new Set([
  "(tabs)",
  "chat",
  "calendar",
  "channel",
]);

/**
 * One screen of the app, or the still shape of one while the gate is drawing
 * from the kept copy and this screen has none. Asked per screen, not at the
 * gate: until the gate draws the stack, the router can't say which screen the
 * launch is opening (`usePathname` reads "/").
 */
export function UntilChecked({
  route,
  pushed,
  children,
}: {
  route: string;
  /** Over another screen, so what stands in for it draws the way back. */
  pushed: boolean;
  children: ReactNode;
}) {
  return useGateOpen() || DRAWS_BEFORE_CHECK.has(route) ? (
    children
  ) : (
    <LoadingScreen back={pushed} />
  );
}
