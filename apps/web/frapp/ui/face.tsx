"use client";

import * as Avatar from "@radix-ui/react-avatar";
import type { ReactNode } from "react";
import { faceInitials, faceLabel } from "@repo/validation";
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
 * `away` is the word for a person who is not around ("Idle", "Offline",
 * from `awayWordFor`): the fill and the photo fade, the letters stay at full
 * strength so they still read at 4.5:1 (#6680), and the word joins the name
 * a screen reader hears. With no name, no photo and no symbol it draws the
 * bare shape: the loading look, never a made-up identity.
 *
 * `notice` is a thing drawn round: a notification no person is behind
 * (R10Bell's `.fk`), so it reads as a notice beside the people in the list,
 * not as a file. `badge` is the small round on the lower right that names a
 * notification's kind (R10Bell's `.kb2`: a typed mark or a symbol), a
 * `count` round with its 2px ring inside; a symbol in it is sized `1em`, so
 * it matches the mark's caption type. It is drawn outside the face's clip, ringed in the
 * floating surface the bell's panel sits on, and decorative: the row says
 * the kind in words.
 */
const FACE_SIZE_CLASSES = {
  /** In a reply's quote (#8205): too small for letters, so the tint alone. */
  tiny: "fr:size-face-tiny",
  small: "fr:size-face-small fr:text-caption",
  base: "fr:size-face fr:text-caption",
  medium: "fr:size-face-medium fr:text-meta",
  large: "fr:size-face-large fr:text-label",
  /** A member's card, over the band in their title's colour. */
  card: "fr:size-face-card fr:text-display-small",
  /** Whose name a page is showing a whole room (the bid vote's stage). */
  stage: "fr:size-face-stage fr:text-display",
  /** Your own Profile's portrait when you have no photo (2026-12-14). */
  portrait: "fr:size-face-portrait fr:text-display-large",
} as const;

const FACE_SHAPE_CLASSES = {
  person: "fr:rounded-full",
  thing: "fr:rounded-tile",
  notice: "fr:rounded-full",
} as const;

export type FaceSize = keyof typeof FACE_SIZE_CLASSES;
export type FaceShape = keyof typeof FACE_SHAPE_CLASSES;

export function Face({
  name,
  src,
  tint,
  shape = "person",
  size = "base",
  away = null,
  className,
  badge,
  children,
}: {
  /** Whose face, or what: read out, and the source of the initials. */
  name: string | null | undefined;
  /** The photo, when there is one. */
  src?: string | null;
  /** The fill, and the letters' or the symbol's colour, with no photo. */
  tint?: { fill: string; text: string } | null;
  shape?: FaceShape;
  size?: FaceSize;
  /** The word for a person who is not around; none means they are. */
  away?: string | null;
  className?: string;
  /** The kind's mark or symbol on the face's corner, when there is one. */
  badge?: ReactNode;
  /**
   * A thing's symbol, shown when it has no picture; or a person's, in their
   * tint, for someone whose name isn't said.
   */
  children?: ReactNode;
}) {
  const initials = faceInitials(name);
  const fill = tint?.fill ?? null;
  const face = (
    <Avatar.Root
      role="img"
      aria-label={faceLabel(name, away)}
      style={
        tint
          ? away
            ? { color: tint.text }
            : { backgroundColor: tint.fill, color: tint.text }
          : undefined
      }
      className={cn(
        "fr:relative fr:grid fr:shrink-0 fr:place-items-center fr:overflow-hidden fr:font-bold fr:text-text-muted fr:select-none",
        !away && !fill && "fr:bg-fill-active",
        FACE_SIZE_CLASSES[size],
        FACE_SHAPE_CLASSES[shape],
        className,
      )}
    >
      {away ? (
        // Away fades the picture, never the letters: a faded root took the
        // initials under 3.5:1 (#6680).
        <span
          aria-hidden="true"
          data-face-fill=""
          style={fill ? { backgroundColor: fill } : undefined}
          className={cn(
            "fr:absolute fr:inset-0 fr:opacity-away",
            !fill && "fr:bg-fill-active",
          )}
        />
      ) : null}
      {src ? (
        <Avatar.Image
          src={src}
          alt=""
          // A face is a person, not a file: dragging it lifts a ghost of
          // the picture out of the row (#6721).
          draggable={false}
          className={cn(
            "fr:absolute fr:inset-0 fr:size-full fr:object-cover",
            away && "fr:opacity-away",
          )}
        />
      ) : null}
      <Avatar.Fallback
        aria-hidden="true"
        delayMs={src ? 300 : 0}
        className="fr:relative fr:grid fr:place-items-center fr:[&>svg]:size-icon"
      >
        {children ?? (size === "tiny" ? null : initials)}
      </Avatar.Fallback>
    </Avatar.Root>
  );
  if (!badge) return face;
  return (
    <span className="fr:relative fr:inline-grid fr:shrink-0">
      {face}
      <span
        aria-hidden="true"
        data-face-badge=""
        className="fr:absolute fr:-right-1 fr:-bottom-1 fr:grid fr:size-count fr:place-items-center fr:rounded-full fr:border-(length:--spacing-0_5) fr:border-float fr:bg-face-badge fr:text-caption fr:font-bold fr:text-text"
      >
        {badge}
      </span>
    </span>
  );
}

/**
 * Faces side by side, each over the last: who has a task for several, at a
 * row's end (R2Tasks, R3EventPast). Pass small `Face`s. `ringed` puts the
 * pane's own ground round each, so they stand off a photo.
 */
export function FaceStack({
  ringed = false,
  children,
}: {
  ringed?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "fr:flex",
        ringed
          ? "fr:*:not-first:-ml-2 fr:*:box-content fr:*:border-2 fr:*:border-pane"
          : "fr:-space-x-1",
      )}
    >
      {children}
    </span>
  );
}
