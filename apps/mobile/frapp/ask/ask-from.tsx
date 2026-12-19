import { useRouter } from "expo-router";
import { ASK_COPY } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { askAboutPath, type AskFromKind } from "../shell/places";
import type { MenuEntry } from "../ui/menu";
import { useMayAsk } from "./ask-access";

/**
 * The ⋯ row that opens Ask with this screen's record attached (#7997), for a
 * member who may ask. The + is on the tabs only, so a pushed screen's own ⋯
 * is where its Ask starts; back returns to the screen.
 */
export function useAskAboutRow(
  kind: AskFromKind,
  id: string | null,
): MenuEntry | null {
  const router = useRouter();
  const access = useMayAsk();
  if (!id || access !== "yes") return null;
  return {
    label: ASK_COPY.ask_here,
    icon: "ask",
    onSelect: () => router.push(asRoute(askAboutPath(kind, id))),
  };
}
