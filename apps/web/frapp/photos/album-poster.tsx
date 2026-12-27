"use client";

import type { ReactNode, Ref } from "react";
import { useMemberDisplayNames, type PhotoAlbum } from "@repo/hooks";
import { albumFaces, albumWhen } from "@repo/hooks/album-look";
import { color, coverShade, size, space } from "@repo/theme/tokens";
import {
  albumLockWord,
  albumPeopleLabel,
  photoCountLabel,
} from "@repo/validation";
import { AboutMark } from "@repo/ui/web/word-mark";
import { cn } from "../ui/cn";
import { EmojiText } from "@repo/ui/web/emoji";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { PhotoFade } from "../ui/photo-fade";
import { SkeletonWords } from "@repo/ui/web/skeleton";
import { AlbumImage } from "./photo-square";

/** Faces of who added the photos, before "+30", and in a narrow pane. */
const FACES_SHOWN = 6;
const FACES_NARROW = 4;

/** How much of the cover's foot is under its album's name. */
const UNDER_NAME = space[14];
/** What a pane's body leaves over its first line (`PaneBody`). */
const BODY_TOP = space[0.5];
/** How far down the dark behind the pane's header goes. */
const HEADER_SHADE = size.paneHeader * 2;

/**
 * An album's cover across the top of its pane, behind the pane's header and
 * the album's name (Paul, 2026-12-25, "Poster"). It is the pane's and not its
 * body's, so it runs the pane's whole width, the body's scroll bar's room
 * too: the pane slides it up with the body (`ref`), and the dark behind the
 * header stays, so its words read whatever part of the photo is under them. A
 * new cover being dragged into place is drawn here in its stead (`children`).
 * An album not read yet has its cover's place.
 */
export function AlbumCover({
  ref,
  album,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  album: PhotoAlbum | undefined;
  children?: ReactNode;
}) {
  return (
    <>
      <div
        ref={ref}
        className="fr:absolute fr:inset-x-0 fr:top-0 fr:h-album-cover fr:overflow-hidden"
      >
        {children ? (
          children
        ) : album?.cover ? (
          <AlbumImage
            key={album.cover_photo_id}
            photo={album.cover}
            focus={album.cover_focus}
            full
          />
        ) : (
          <div className="fr:size-full fr:bg-fill-active" />
        )}
        <PhotoFade stops={coverShade.poster} into={color.pane} />
      </div>
      <div
        className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-0"
        style={{ height: HEADER_SHADE }}
      >
        <PhotoFade stops={coverShade.header} into={color.pane} />
      </div>
    </>
  );
}

/** An album's name, with its lock when only a locked channel's people see it. */
export function AlbumName({
  album,
}: {
  album: Pick<PhotoAlbum, "title" | "limited_to">;
}) {
  return (
    <div className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
      {/* The header names the page for a screen reader (its `back`). */}
      <p
        aria-hidden="true"
        className="fr:m-0 fr:min-w-0 fr:truncate fr:text-display-large fr:text-text"
      >
        <EmojiText text={album.title} />
      </p>
      {album.limited_to ? (
        <AboutMark
          mark="lock"
          beside="title"
          word={albumLockWord(album.limited_to.name)}
        />
      ) : null}
    </div>
  );
}

const WORDS_CLASS =
  "fr:@container fr:mb-4 fr:flex fr:shrink-0 fr:items-end fr:justify-between fr:gap-4";
const WORDS_HEIGHT = size.albumCover - size.paneHeader - BODY_TOP - UNDER_NAME;

/** The place of an album's words while it is read. */
export function AlbumWordsSkeleton() {
  return (
    <div className={WORDS_CLASS} style={{ height: WORDS_HEIGHT }}>
      <div className="fr:flex fr:flex-1 fr:flex-col fr:gap-1">
        <SkeletonWords size="displayLarge" width="short" />
        <SkeletonWords size="label" width="short" />
      </div>
    </div>
  );
}

/**
 * The album's name on its cover's foot, how many photos it has and when, and
 * who added them. While a new cover is dragged into place they step back.
 */
export function AlbumWords({
  album,
  count,
  placing,
}: {
  album: PhotoAlbum;
  /** Every photo of it, read or not (`albumLength`). */
  count: number;
  /** A new cover is being dragged into place under them. */
  placing: boolean;
}) {
  return (
    <div
      className={cn(WORDS_CLASS, placing && "fr:opacity-framed-name")}
      style={{ height: WORDS_HEIGHT }}
    >
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
        <AlbumName album={album} />
        <p className="fr:m-0 fr:truncate fr:text-label fr:text-text-on-photo fr:tabular-nums">
          {[photoCountLabel(count), albumWhen(album)]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
      {placing ? null : <People album={album} />}
    </div>
  );
}

const MORE_CLASS = "fr:text-label fr:text-text-on-photo fr:tabular-nums";

/** Who added the photos: the few who added the most, and how many more. */
function People({ album }: { album: PhotoAlbum }) {
  const names = useMemberDisplayNames();
  const { ids, more } = albumFaces(album.contributors, FACES_SHOWN);
  if (ids.length === 0) return null;
  const moreNarrow = more + Math.max(0, ids.length - FACES_NARROW);
  return (
    <div
      role="img"
      aria-label={albumPeopleLabel(album.contributors.count)}
      className="fr:flex fr:shrink-0 fr:items-center fr:gap-1.5"
    >
      <FaceStack
        ringed
        faceClasses={ids.map((_, index) =>
          index >= FACES_NARROW ? "fr:@max-photos-wide:hidden" : undefined,
        )}
      >
        {ids.map((id) => (
          <Face
            key={id}
            name={names.nameFor(id)}
            src={names.avatarFor(id)}
            tint={names.avatarTintFor(id)}
          />
        ))}
      </FaceStack>
      {more > 0 ? (
        <span className={cn(MORE_CLASS, "fr:@max-photos-wide:hidden")}>
          +{more}
        </span>
      ) : null}
      {moreNarrow > 0 ? (
        <span className={cn(MORE_CLASS, "fr:hidden fr:@max-photos-wide:block")}>
          +{moreNarrow}
        </span>
      ) : null}
    </div>
  );
}
