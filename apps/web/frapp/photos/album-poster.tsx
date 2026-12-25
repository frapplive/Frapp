"use client";

import type { ReactNode, Ref } from "react";
import { useMemberDisplayNames, type PhotoAlbum } from "@repo/hooks";
import { albumFaces, albumWhen } from "@repo/hooks/album-look";
import { color, coverShade, size, space } from "@repo/theme/tokens";
import {
  albumLockWord,
  albumPeopleLabel,
  photoCountLabel,
  PHOTOS_COPY,
} from "@repo/validation";
import { AboutMark } from "../ui/about-mark";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { PhotoFade } from "../ui/photo-fade";
import { AlbumImage } from "./photo-square";

/** Faces of who added the photos, before "+30". */
const FACES_SHOWN = 6;

/** How much of the cover's foot is under its album's name. */
const UNDER_NAME = space[14];
/** What a pane's body leaves over its first line (`PaneBody`). */
const BODY_TOP = space[0.5];

/**
 * An album's cover across the top of its pane, behind the pane's header and
 * the album's name (Paul, 2026-12-25, "Poster"). It is the pane's and not its
 * body's, so it runs the pane's whole width, the body's scroll bar's room
 * too: the pane slides it up with the body (`ref`). A new cover being dragged
 * into place is drawn here in its stead (`children`).
 */
export function AlbumCover({
  ref,
  album,
  children,
}: {
  ref: Ref<HTMLDivElement>;
  album: PhotoAlbum;
  children?: ReactNode;
}) {
  return (
    <div
      ref={ref}
      className="fr:absolute fr:inset-x-0 fr:top-0 fr:h-album-cover fr:overflow-hidden"
    >
      {children ? (
        children
      ) : album.cover ? (
        <AlbumImage
          key={album.cover_photo_id}
          photo={album.cover}
          focus={album.cover_focus}
          full
        />
      ) : null}
      <PhotoFade stops={coverShade.pane} into={color.pane} />
    </div>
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

/**
 * The album's name on its cover's foot, how many photos it has and when, and
 * who added them. While a cover is picked it says so in place of the last
 * two, and while one is dragged into place the name steps back.
 */
export function AlbumWords({
  album,
  count,
  cover,
}: {
  album: PhotoAlbum;
  /** Every photo of it, read or not (`albumLength`). */
  count: number;
  /** Which step of Change cover the page is at. */
  cover: "pick" | "place" | null;
}) {
  return (
    <div
      className={cn(
        "fr:mb-4 fr:flex fr:shrink-0 fr:items-end fr:justify-between fr:gap-4",
        cover === "place" && "fr:opacity-framed-name",
      )}
      style={{
        height: size.albumCover - size.paneHeader - BODY_TOP - UNDER_NAME,
      }}
    >
      <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1">
        <AlbumName album={album} />
        {cover === "pick" ? (
          <p role="status" className="fr:m-0 fr:text-label fr:text-text">
            {PHOTOS_COPY.pickCover}
          </p>
        ) : (
          <p className="fr:m-0 fr:truncate fr:text-label fr:text-text-muted fr:tabular-nums">
            {[photoCountLabel(count), albumWhen(album)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </div>
      {cover ? null : <People album={album} />}
    </div>
  );
}

/** Who added the photos: the few who added the most, and how many more. */
function People({ album }: { album: PhotoAlbum }) {
  const names = useMemberDisplayNames();
  const { ids, more } = albumFaces(album.contributors, FACES_SHOWN);
  if (ids.length === 0) return null;
  return (
    <div
      role="img"
      aria-label={albumPeopleLabel(album.contributors.count)}
      className="fr:flex fr:shrink-0 fr:items-center fr:gap-1.5"
    >
      <span className="fr:flex fr:-space-x-2">
        {ids.map((id) => (
          // The pane's own ground round each, so it stands off the photo.
          <span key={id} className="fr:rounded-full fr:bg-pane fr:p-0.5">
            <Face
              name={names.nameFor(id)}
              src={names.avatarFor(id)}
              tint={names.avatarTintFor(id)}
            />
          </span>
        ))}
      </span>
      {more > 0 ? (
        <span className="fr:text-label fr:text-text-muted fr:tabular-nums">
          +{more}
        </span>
      ) : null}
    </div>
  );
}
