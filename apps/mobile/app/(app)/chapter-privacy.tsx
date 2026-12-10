/** Chapter settings → Privacy (#6028): see `ChapterPrivacyPage`. */
import { ChapterPrivacyPage } from "@/components/settings/chapter-privacy-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/chapter-privacy", ChapterPrivacyPage);
