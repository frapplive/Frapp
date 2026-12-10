/** Chapter settings → Organization type (#6027): see `ChapterTypePage`. */
import { ChapterTypePage } from "@/components/settings/chapter-type-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/chapter-type", ChapterTypePage);
