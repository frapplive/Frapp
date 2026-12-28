import { useAskThreads } from "@repo/hooks";
import { ASK_COPY, type AskAttachedKind } from "@repo/validation";
import { askThreadPath } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { useMayAsk } from "./ask-access";

/**
 * The ⋯ row that starts a thread with this screen's record attached (#7997),
 * for a member who may ask. The + is on the tabs only, so a pushed screen's
 * own ⋯ is where its Ask starts; back returns to the screen.
 */
export function useAskAboutRow(
  kind: AskAttachedKind,
  id: string | null,
): MenuEntry | null {
  const navigate = useShellNav();
  const { startThread } = useAskThreads();
  const access = useMayAsk();
  if (!id || access !== "yes") return null;
  return {
    label: ASK_COPY.ask_here,
    icon: "compose",
    onSelect: () =>
      navigate(askThreadPath(startThread({ from: { kind, id } }))),
  };
}
