import { SHELL_PLACE_NAMES } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** The Directory, until its stage of the cutover builds it. */
export default function NewFrappDirectory() {
  return <PlaceholderScreen title={SHELL_PLACE_NAMES.directory} />;
}
