import { Redirect } from "expo-router";
import { settingsPageRoute } from "@/frapp/shell/places";
import { asRoute } from "@/lib/href";

/**
 * Appearance (#6720), a page of your Settings since 3F10 (#7452): its old
 * route, which Profile's "..." and the gallery open, goes on to the page.
 */
export default function NewFrappAppearance() {
  return <Redirect href={asRoute(settingsPageRoute({ id: "appearance" }))} />;
}
