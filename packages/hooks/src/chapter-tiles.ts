import { useMemo } from "react";
import {
  CHAPTER_TAB_WORDS,
  isRushFollowUpDue,
  isRushWorkOpen,
  type ShellAccess,
  type ShellPlace,
} from "@repo/validation";
import { resourcesViews } from "./backwork-view";
import { changedTime, documentChangedAt } from "./resources-browse";
import { useDocumentsSummary } from "./use-documents";
import { useMembers } from "./use-members";
import { usePhotoAlbums, type PhotoAlbumSummary } from "./use-photo-albums";
import {
  useRushPipeline,
  type RushPipelineCandidate,
} from "./use-rush-pipeline";
import { useLocalDay } from "./use-now";

/**
 * What each of the Chapter tab's tiles says and shows (#9142), from the read
 * its place makes, so a tile warms its page. A tile whose read is out, or
 * failed, says nothing: its name still opens it.
 */

/** A tile's line. `empty` is a place with nothing in it. */
type Tile = { line?: string; empty: boolean };

/** How many faces stand on the Directory's tile. */
const TILE_FACES = 7;
/** How many prints lie on Photos'. */
const TILE_PRINTS = 2;

type Member = {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  is_alumni: boolean;
};

export interface DirectoryTile extends Tile {
  faces: Pick<Member, "user_id" | "display_name" | "avatar_url">[];
}

export function directoryTile(
  members: readonly Member[] | undefined,
): DirectoryTile {
  if (!members) return { empty: false, faces: [] };
  const current = members.filter((member) => !member.is_alumni);
  const alumni = members.length - current.length;
  return {
    line: CHAPTER_TAB_WORDS.directory(current.length, alumni),
    // Only them so far.
    empty: members.length < 2,
    // The ones with a photo stand in front of the ones with letters.
    faces: [...current]
      .sort(
        (a, b) =>
          Number(!a.avatar_url) - Number(!b.avatar_url) ||
          a.display_name.localeCompare(b.display_name),
      )
      .slice(0, TILE_FACES),
  };
}

export function resourcesTile(
  documents: readonly Parameters<typeof documentChangedAt>[0][] | undefined,
): Tile {
  if (!documents) return { empty: false };
  const changed = (doc: (typeof documents)[number]) =>
    changedTime(documentChangedAt(doc)) ?? 0;
  const newest = documents.reduce<(typeof documents)[number] | null>(
    (best, doc) => (!best || changed(doc) > changed(best) ? doc : best),
    null,
  ) as { title?: string } | null;
  return { line: newest?.title, empty: documents.length === 0 };
}

export interface PhotosTile extends Tile {
  /** The newest album, where Add photos goes. */
  albumId?: string;
  prints: { id: string; cover: NonNullable<PhotoAlbumSummary["cover"]> }[];
}

/** The newest album by name, and the covers of the newest two. */
export function photosTile(
  albums: readonly PhotoAlbumSummary[] | undefined,
): PhotosTile {
  const newest = albums?.[0];
  return {
    line: newest && CHAPTER_TAB_WORDS.photos(newest.title, newest.photo_count),
    empty: albums?.length === 0,
    albumId: newest?.id,
    prints: (albums ?? [])
      .flatMap(({ cover, cover_photo_id: id }) =>
        cover && id ? [{ id, cover }] : [],
      )
      .slice(0, TILE_PRINTS),
  };
}

export interface RecruitmentTile extends Tile {
  /** Follow-ups due today or past. */
  toFollowUp: number;
}

export function recruitmentTile(
  candidates: readonly RushPipelineCandidate[] | undefined,
  today: string,
): RecruitmentTile {
  if (!candidates) return { empty: false, toFollowUp: 0 };
  const open = candidates.filter(isRushWorkOpen);
  const toFollowUp = open.filter((one) => isRushFollowUpDue(one, today)).length;
  return {
    line: CHAPTER_TAB_WORDS.recruitment(open.length, toFollowUp),
    empty: candidates.length === 0,
    toFollowUp,
  };
}

/** The tiles, reading only the places this member has. */
export function useChapterTiles({
  places,
  access,
}: {
  places: readonly ShellPlace[];
  access: ShellAccess;
}) {
  const has = (place: ShellPlace) => places.includes(place);
  const members = useMembers({ enabled: has("directory") }).data;
  const documents = useDocumentsSummary({
    enabled: has("resources") && resourcesViews(access).includes("documents"),
  }).data?.documents;
  const albums = usePhotoAlbums({ enabled: has("photos") }).data;
  const pipeline = useRushPipeline({ enabled: has("recruitment") }).data;
  const today = useLocalDay();
  return {
    directory: useMemo(() => directoryTile(members), [members]),
    resources: useMemo(() => resourcesTile(documents), [documents]),
    photos: useMemo(() => photosTile(albums), [albums]),
    recruitment: useMemo(
      () => recruitmentTile(pipeline?.candidates, today),
      [pipeline, today],
    ),
  };
}
