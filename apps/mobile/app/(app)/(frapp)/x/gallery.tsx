import { useLocalSearchParams } from "expo-router";
import { Gallery } from "@/frapp/gallery/gallery";
import { Sheet } from "@/frapp/gallery/sheet/sheet";

/**
 * The new Frapp's component gallery on the phone (cutover Stage 1, #6446):
 * every component in every state, for Paul's one look. Preview only, and
 * reached from the Profile tab's menu. With `sheet` it opens Stage 3H's
 * batch sheet instead (#7423).
 */
export default function NewFrappGallery() {
  const { sheet } = useLocalSearchParams<{ sheet?: string }>();
  if (typeof sheet === "string") return <Sheet screen={sheet} />;
  return <Gallery />;
}
