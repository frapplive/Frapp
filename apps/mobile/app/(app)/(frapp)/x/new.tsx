import { useLocalSearchParams } from "expo-router";
import { NEW_ACTION_LABELS, SHELL_WORDS } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/**
 * What a tile of the plus sheet opens until its family's stage builds the
 * real thing: a page named for the tile ("New event"), with a way back.
 */
export default function NewFrappNewThing() {
  const { action } = useLocalSearchParams<{ action?: string }>();
  const title =
    action && action in NEW_ACTION_LABELS
      ? NEW_ACTION_LABELS[action as keyof typeof NEW_ACTION_LABELS]
      : SHELL_WORDS.new;
  return <PlaceholderScreen title={title} />;
}
