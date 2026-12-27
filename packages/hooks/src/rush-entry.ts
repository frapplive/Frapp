import { rushPipelineAccess, type RushPipelineAccess } from "./rush-pipeline";
import { useCurrentChapter } from "./use-chapters";
import { useMyPermissions } from "./use-user";
import { memberViewVocabulary, vocab } from "@repo/org-archetypes";
import { isModuleEnabled } from "@repo/validation";

/**
 * The phone's recruitment pipeline (#5924): who may open it, what the chapter
 * calls it. Moved here from `apps/mobile/lib/rush` so
 * the new tree's screens (#6457, 3G7) read it without crossing the fence. The rules are `@repo/hooks`'
 * `rush-pipeline.ts`, which web's page applies too; this only reads them the
 * way the phone's two screens and the You row need them.
 */

export type RushEntry = {
  /** The chapter's own word for recruitment: "Rush", "Recruitment", "Intake". */
  term: string;
  /** What the viewer may do, from `rushPipelineAccess`. */
  access: RushPipelineAccess;
  /**
   * The You row and the screens: Recruitment on for the chapter, and the
   * viewer holds `members:view` and `rush:view`. False until both reads have
   * answered, so the row never flashes in for a viewer who can't open it.
   */
  show: boolean;
  /**
   * Both reads have answered. A screen opened by a link waits for this before
   * it sends a viewer who can't use it back to You.
   */
  settled: boolean;
};

export function useRushEntry(): RushEntry {
  const chapter = useCurrentChapter().data;
  const permissions = useMyPermissions().data?.permissions;
  const term = vocab("recruitment", memberViewVocabulary(chapter ?? undefined));
  const access = rushPipelineAccess(permissions);
  const settled = chapter != null && permissions !== undefined;
  const moduleOn =
    chapter != null && isModuleEnabled(chapter.enabled_modules, "rush");
  return {
    term,
    access,
    show: settled && moduleOn && access.view,
    settled,
  };
}
