/** Chapter settings → Identity & founding (#6027): see `ChapterIdentityPage`. */
import { ChapterIdentityPage } from "@/components/settings/chapter-identity-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff("/chapter-identity", ChapterIdentityPage);
