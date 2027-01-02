import { useDirectory, type Directory } from "@repo/hooks";
import { directoryModulesOn } from "@repo/hooks/directory-views";
import { useChapterModules } from "../chat/chapter-modules";

/**
 * The chapter's people, read for one of them: a member's card, their points,
 * your own Profile. It finds anyone, alumni included, whatever list the
 * Directory is on.
 */
export function useChapterDirectory(): Directory {
  const modules = useChapterModules();
  return useDirectory({
    list: "actives",
    sort: null,
    ...directoryModulesOn(modules),
  });
}
