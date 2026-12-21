import { ASK_COPY } from "@repo/validation";
import type { AskFromKind } from "../shell/places";
import type { MenuEntry } from "../ui/menu";
import { Wordmark } from "../ui/wordmark";
import { useMayAsk } from "./ask-access";
import { useOpenAsk } from "./ask-open";

/**
 * The ⋯ row that opens Frapp Intelligence with this screen's record attached
 * (#7997, #8548), for a member who may ask. Draws the wordmark alone; back
 * returns to the screen.
 */
export function useAskAboutRow(
  kind: AskFromKind,
  id: string | null,
): MenuEntry | null {
  const access = useMayAsk();
  const openAsk = useOpenAsk();
  if (!id || access !== "yes") return null;
  return {
    label: ASK_COPY.name,
    labelNode: <Wordmark role="label" />,
    onSelect: () => openAsk({ opened: { kind, id } }),
  };
}
