import { SHELL_PLACE_NAMES } from "@repo/validation";
import { PlaceholderScreen } from "@/frapp/shell/placeholder-screen";

/** Chapter settings, until its stage of the cutover builds them. */
export default function NewFrappChapterSettings() {
  return <PlaceholderScreen title={SHELL_PLACE_NAMES.chapterSettings} />;
}
