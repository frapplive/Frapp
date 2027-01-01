import { useShellLook } from "@repo/hooks/shell-look";
import { channelsHomeReads } from "@repo/validation";
import { useServesChapterFeatures } from "@repo/hooks/tenant-kind";

/**
 * What the sections over the channel list may read (`channelsHomeReads`, one
 * rule with web), and nothing until the space is known to be a chapter: a
 * council's routes refuse both (#5933). The space this phone kept counts as
 * known while the live read is out (#8691).
 */
export function useHomeReads(): {
  events: boolean;
  tasks: boolean;
  /** Whether the space is known yet. */
  known: boolean;
} {
  const { chapter, access } = useShellLook();
  const known = useServesChapterFeatures() || chapter !== undefined;
  const { events, tasks } = channelsHomeReads(access);
  return { events: known && events, tasks: known && tasks, known };
}
