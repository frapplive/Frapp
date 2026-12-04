"use client";

import * as Avatar from "@radix-ui/react-avatar";
import type { ReactNode } from "react";
import { faceInitials } from "@repo/validation";
import { cn } from "./cn";

/**
 * A face: the picture of a person or of a thing. A circle is a person; a
 * rounded square is a thing or a place (a file, a folder, a channel, a
 * chapter). The shape is how a row says which it is before it is read.
 *
 * A person with no photo shows their initials on their own tint: pass what
 * `useMemberDisplayNames().avatarTintFor(userId)` answers, which inside the
 * new tree is the member's stable slot in the `faceTint` tokens (#6515). A
 * thing with no picture shows its symbol (`children`) on a neutral tile.
 *
 * `away` dims a person who is not around. With no name, no photo and no
 * symbol it draws the bare shape: the loading look, never a made-up identity.
 */
const FACE_SIZE_CLASSES = {
  small: "fr:size-face-small fr:text-caption",
  base: "fr:size-face fr:text-caption",
  medium: "fr:size-face-medium fr:text-meta",
  large: "fr:size-face-large fr:text-label",
} as const;

const FACE_SHAPE_CLASSES = {
  person: "fr:rounded-full",
  thing: "fr:rounded-tile",
} as const;

export type FaceSize = keyof typeof FACE_SIZE_CLASSES;
export type FaceShape = keyof typeof FACE_SHAPE_CLASSES;

export function Face({
  name,
  src,
  tint,
  shape = "person",
  size = "base",
  away = false,
  className,
  children,
}: {
  /** Whose face, or what: read out, and the source of the initials. */
  name: string | null | undefined;
  /** The photo, when there is one. */
  src?: string | null;
  /** The fill and the letters' colour for a person with no photo. */
  tint?: { fill: string; text: string } | null;
  shape?: FaceShape;
  size?: FaceSize;
  away?: boolean;
  className?: string;
  /** A thing's symbol, shown when it has no picture. */
  children?: ReactNode;
}) {
  const initials = faceInitials(name);
  return (
    <Avatar.Root
      role="img"
      aria-label={name ?? undefined}
      style={
        tint && !children
          ? { backgroundColor: tint.fill, color: tint.text }
          : undefined
      }
      className={cn(
        "fr:relative fr:grid fr:shrink-0 fr:place-items-center fr:overflow-hidden fr:bg-fill-active fr:font-bold fr:text-text-muted fr:select-none",
        FACE_SIZE_CLASSES[size],
        FACE_SHAPE_CLASSES[shape],
        away && "fr:opacity-away",
        className,
      )}
    >
      {src ? (
        <Avatar.Image
          src={src}
          alt=""
          // A face is a person, not a file: dragging it lifts a ghost of
          // the picture out of the row (#6721).
          draggable={false}
          className="fr:absolute fr:inset-0 fr:size-full fr:object-cover"
        />
      ) : null}
      <Avatar.Fallback
        aria-hidden="true"
        delayMs={src ? 300 : 0}
        className="fr:grid fr:place-items-center fr:[&>svg]:size-icon"
      >
        {children ?? initials}
      </Avatar.Fallback>
    </Avatar.Root>
  );
}
