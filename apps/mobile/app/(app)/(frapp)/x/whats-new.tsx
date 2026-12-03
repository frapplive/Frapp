import { SHELL_WORDS } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** What's new, until its stage of the cutover builds it. */
export default function NewFrappWhatsNew() {
  return <PlaceholderScreen title={SHELL_WORDS.whatsNew} />;
}
