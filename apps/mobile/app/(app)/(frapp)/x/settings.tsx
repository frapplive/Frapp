import { SHELL_WORDS } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** Your own Settings, until its stage of the cutover builds them. */
export default function NewFrappSettings() {
  return <PlaceholderScreen title={SHELL_WORDS.settings} />;
}
