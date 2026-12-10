/** Chapter settings → Vocabulary (#6027): see `ChapterVocabularyPage`. */
import { ChapterVocabularyPage } from "@/components/settings/chapter-vocabulary-page";
import { withSettingsHandoff } from "@/lib/links/settings-handoff";

// An arrival from outside opens its page in the new Settings (3F10, #7452).
export default withSettingsHandoff(
  "/chapter-vocabulary",
  ChapterVocabularyPage,
);
