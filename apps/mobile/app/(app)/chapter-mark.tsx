/** Chapter settings → Chapter mark (#6027): see `ChapterMarkPage`. */
import { ChapterMarkPage } from "@/components/settings/chapter-mark-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/chapter-mark", ChapterMarkPage);
