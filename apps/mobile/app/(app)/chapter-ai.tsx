/** Chapter settings → AI (#6028): see `ChapterAiPage`. */
import { ChapterAiPage } from "@/components/settings/chapter-ai-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/chapter-ai", ChapterAiPage);
