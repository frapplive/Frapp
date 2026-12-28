import type { MemberDisplayNames } from "./use-members";

/**
 * A member as a face draws them: their photo, or their initials on their own
 * color. `name` is what the row already says when the roster can't.
 */
export const memberFace = (
  {
    avatarFor,
    avatarTintFor,
    nameFor,
  }: Pick<MemberDisplayNames, "avatarFor" | "avatarTintFor" | "nameFor">,
  userId: string,
  name: string | null = nameFor(userId),
) => ({ name, src: avatarFor(userId), tint: avatarTintFor(userId) });
