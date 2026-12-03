import { SHELL_PLACE_NAMES } from "@repo/validation";
import { PlaceholderTab } from "@/frapp/shell/placeholder-tab";

/**
 * Messages, until the pilot builds it (Stage 2, #6450): the route is the
 * tab, and the pilot replaces what it returns with its own screen.
 */
export default function NewFrappMessages() {
  return <PlaceholderTab title={SHELL_PLACE_NAMES.messages} />;
}
