import { useLocalSearchParams } from "expo-router";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";
import { newThingTitle } from "@/frapp/shell/places";

/**
 * What a tile of the plus sheet opens until its family's stage builds the
 * real thing: a page named for the tile ("New event"), with a way back.
 */
export default function NewFrappNewThing() {
  const { action } = useLocalSearchParams<{ action?: string }>();
  return <PlaceholderScreen title={newThingTitle(action)} />;
}
