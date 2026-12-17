import { Redirect } from "expo-router";
import { HOME_PATH } from "@/frapp/shell/places";

/**
 * The app's own address, `/`, which a cold start opens: Chat, where Frapp
 * opens (`HOME_PATH`, the boards' "What opens first"). Outside `(app)`, so
 * the redirect puts the one stack of tabs in its place rather than a second
 * one over the first; the `(app)` gate then sends a signed-out member to
 * sign-in, as from any other screen.
 */
export default function Home() {
  return <Redirect href={HOME_PATH} />;
}
