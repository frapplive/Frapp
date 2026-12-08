import type { TaskStatusTone } from "@repo/hooks";
import type { SignetTokens } from "@repo/theme/signet";

/**
 * A status tone's hue on the phone, for `StatusChip`, where web hands the
 * same tone to its `Badge` as a kind. A status colour, never the chapter
 * accent (`components.md` §5). One map for every tone the shared rules
 * return: a task's status (`taskStatusTone` in `@repo/hooks/task-card`,
 * #4133) and an Activity row's badge (`ActivityBadgeVariant`, a subset of
 * the same names).
 *
 * `outline` is quiet, the muted text colour. An Activity row draws its
 * outline badge as `HairlineChip` instead, as web draws it as a hairline
 * (#4132), and its `warning`, an ask, as the action it opens (`ActivityAsk`,
 * #4173); both cases stay so the map is total.
 */
export function statusToneHue(
  tone: TaskStatusTone,
  tokens: SignetTokens,
): string {
  switch (tone) {
    case "outline":
      return tokens.color.text.mutedForeground;
    case "info":
      return tokens.color.semantic.info;
    case "success":
      return tokens.color.semantic.success;
    case "warning":
      return tokens.color.semantic.warning;
    case "destructive":
      return tokens.color.semantic.destructive;
  }
}
