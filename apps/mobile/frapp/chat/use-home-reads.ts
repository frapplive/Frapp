import { channelsHomeReads } from "@repo/validation";
import { useServesChapterFeatures } from "@/lib/tenant-kind";
import { useShellAccess } from "../shell/use-shell-access";

/**
 * What the sections over the channel list may read (`channelsHomeReads`, one
 * rule with web), and nothing until the space is known to be a chapter: a
 * council's routes refuse both (#5933).
 */
export function useHomeReads(): { events: boolean; tasks: boolean } {
  const chapter = useServesChapterFeatures();
  const { events, tasks } = channelsHomeReads(useShellAccess().access);
  return { events: chapter && events, tasks: chapter && tasks };
}
