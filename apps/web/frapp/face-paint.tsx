"use client";

import type { ReactNode } from "react";
import { memberAvatarPaintBySlot } from "@repo/hooks/member-avatar-color";
import { MemberAvatarPaintContext } from "@repo/hooks/member-avatar-paint";
import { faceTint } from "@repo/theme/tokens";

/**
 * The new Frapp's paint for a member with no photo: their stable slot in the
 * `faceTint` tokens, so the same person is the same colour everywhere.
 */
const FACE_PAINT = memberAvatarPaintBySlot(faceTint);

/**
 * Mounts that paint over the new tree. `@repo/hooks` says whose face it is
 * and takes the look from the tree it draws in (#6515). The current app's
 * root still wraps this tree and mounts its own paint there, which no import
 * rule can see, so the new tree puts its own over it here.
 */
export function FacePaint({ children }: { children: ReactNode }) {
  return (
    <MemberAvatarPaintContext value={FACE_PAINT}>
      {children}
    </MemberAvatarPaintContext>
  );
}
