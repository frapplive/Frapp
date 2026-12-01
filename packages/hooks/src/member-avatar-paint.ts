"use client";

import { createContext, useContext } from "react";
import {
  memberAvatarPaintByHue,
  type MemberAvatarPaint,
} from "./member-avatar-color";

/**
 * What `MemberAvatarPaintContext` holds when no tree has mounted its paint:
 * the member's bare hue as the letters' color, on no fill. It is readable and
 * plainly not a design, so a tree that forgot its provider shows in review
 * and never passes for a look.
 */
const UNPAINTED_MEMBER_AVATAR: MemberAvatarPaint =
  memberAvatarPaintByHue((hue) => ({ fill: "transparent", text: hue }));

/**
 * The paint the member hooks tint an initials avatar with
 * (`useMemberDisplayNames().avatarTintFor`, `useOwnAvatarTint`,
 * `useActivityFaces`). Each UI tree mounts its own at its root, from its own
 * tokens, which is how this package draws a face in either tree while reading
 * neither tree's theme (#6515; `spec/ui/cutover.md` § The fence). Legacy web
 * and the legacy phone mount `@repo/theme/member-avatar-tint` at their roots
 * (`apps/web/app/providers.tsx`, `apps/mobile/lib/frapp-client.tsx`). Those
 * roots still wrap the new tree, so it mounts its `faceTint` tokens over
 * them in its own layout (`frapp/face-paint.tsx` in each app).
 */
export const MemberAvatarPaintContext = createContext<MemberAvatarPaint>(
  UNPAINTED_MEMBER_AVATAR,
);

/** The mounted tree's paint, for a hook or a component that tints a face. */
export function useMemberAvatarPaint(): MemberAvatarPaint {
  return useContext(MemberAvatarPaintContext);
}
