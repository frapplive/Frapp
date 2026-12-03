import { SHELL_WORDS } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** Frapp Intelligence, until its stage of the cutover builds it. */
export default function NewFrappAsk() {
  return <PlaceholderScreen title={SHELL_WORDS.ask} />;
}
