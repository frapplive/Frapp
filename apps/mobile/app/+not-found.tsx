import { Redirect } from "expo-router";
import { HOME_PATH } from "@/frapp/shell/places";

/**
 * Catch-all for an unmatched path outside `(app)`, whose own catch-all
 * (`[...missing]`) answers any other address with the new tree's not-found
 * screen. It redirects rather than drawing a dead end: Chat is home.
 */
export default function NotFound() {
  return <Redirect href={HOME_PATH} />;
}
