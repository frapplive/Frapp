"use client";

import { ASK_COPY, type AskAttachedKind } from "@repo/validation";
import { useShellPanel } from "../shell/shell-panel";
import type { MenuEntry } from "../ui/menu";
import { Symbol } from "@repo/ui/web/symbol";
import { useAskHost } from "./ask-host";

/**
 * Ask Frapp Intelligence on an event's, a task's or a channel's ⋯ (#7997,
 * #8548): a new thread beside the page, with that record as its first chip.
 * Null for a member without it, so the menu has no row. The phone's twin is
 * `apps/mobile/frapp/ask/ask-from.tsx`.
 */
export function useAskAboutRow(
  kind: AskAttachedKind,
  id: string | null,
): MenuEntry | null {
  const panel = useShellPanel();
  const mayAsk = useAskHost()?.access === "yes";
  if (!panel || !mayAsk || !id) return null;
  return {
    label: ASK_COPY.ask_here,
    icon: <Symbol name="compose" />,
    // The thread's field takes the focus, so the menu must not take it back.
    movesFocus: true,
    onSelect: () => panel.startThread({ from: { kind, id } }),
  };
}
