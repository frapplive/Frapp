import {
  type RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Platform } from "react-native";
import { useRequestChatUploadUrls } from "@repo/hooks";
import { recordUploadFailure } from "@repo/hooks/upload-record";
import { errorToast } from "@repo/ui/phone/toast";
import { COMPOSER_WORDS } from "@repo/validation";
import { capturedAssets } from "@/lib/photo-capture-date";
import { recordLibraryVisit } from "@/lib/photo-pick";
import {
  dropLibraryFile,
  type LibraryFailure,
  type LibraryFile,
  type LibraryPick,
  listenForLibraryFiles,
  type PhotoLibraryRef,
} from "@/modules/photo-picker";
import {
  CHAT_PHOTO_LIMIT,
  chatPhotoOf,
  chatUpload,
  type PickedChatPhoto,
} from "./attachment-upload";
import { chatNetworkState } from "./chat-network-state";
import { useChatScope } from "./chat-scope";
import { PickEndedError } from "./chat-video";
import {
  type NewStagedPhoto,
  type StagedPhoto,
  stagedPhotos,
  stagedPhotosIn,
  stagedPhotosScope,
} from "./staged-photos";
import { deleteVideoFile, newVideoName } from "./video-files";

/**
 * The picks of the library that stands where the keyboard was (#9544), for
 * one message box: what `PhotoLibrary` (`@/modules/photo-picker`) is given.
 *
 * - **Each tap is in the box at once.** The library says a photo is picked
 *   before it has copied it out (seconds, for one kept in iCloud), so the
 *   tile stands with no picture yet and its upload waits for the file.
 *   `onReady` gives the tile its picture and lets the upload go, wherever the
 *   tile is by then: still in the box, or in a message already sent.
 *   `onFail` fails it with a sentence.
 * - **The numbers in the library follow the box.** A tile taken off in the
 *   box, sent, or refused loses its number in the library, and a photo
 *   unpicked in the library loses its tile.
 * - **A message holds ten.** The library is told how many it may still take
 *   (`limit`), counting what came into the box another way; a pick past that
 *   is unpicked again and said. Android's library takes its limit only as it
 *   first opens, so there it is always the whole ten.
 *
 * The files on their way and their uploads are held outside React, as the
 * box's photos are, and the library tells of each file whatever screen is up
 * (`listenForLibraryFiles`): a photo sent before its file landed still goes.
 */

/** A pick whose file the library hasn't handed over yet. */
type Landing = {
  land: (photo: PickedChatPhoto) => void;
  fail: (error: PickEndedError) => void;
  /** Its tile, once it is staged. */
  key: string | null;
  /** What a video's files on the phone go by. */
  name: string | null;
};

/** By the address the library gave the pick, which no other pick has. */
const landings = new Map<string, Landing>();

const WORDS = {
  gone: (what: string) => `That ${what} is no longer in your library.`,
  space: (what: string) => `This phone has no room to add that ${what}.`,
  unreadable: (what: string) => `This phone can't read that ${what}.`,
} as const;

/** A pick as its tile stands before its file is there. */
function waiting(pick: LibraryPick, name: string | null): PickedChatPhoto {
  return {
    previewUri: "",
    width: null,
    height: null,
    ...(name ? { video: { seconds: null, name } } : {}),
    asset: {
      uri: pick.uri,
      width: 0,
      height: 0,
      type: pick.kind === "video" ? "video" : "image",
      fileName: pick.fileName,
      mimeType: pick.mimeType,
      exif: null,
      takenAt: null,
    },
  };
}

/** The file the library handed over, as every other pick comes. */
function landed(file: LibraryFile, name: string | null): PickedChatPhoto {
  const [asset] = capturedAssets([
    {
      uri: file.uri,
      width: file.width,
      height: file.height,
      type: file.kind === "video" ? ("video" as const) : ("image" as const),
      fileName: file.fileName,
      fileSize: file.fileSize,
      mimeType: file.mimeType,
      duration: file.duration,
      exif: file.exif,
    },
  ]);
  const photo = chatPhotoOf(asset!);
  return photo.video && name
    ? { ...photo, video: { ...photo.video, name } }
    : photo;
}

function onReady(file: LibraryFile): void {
  const landing = landings.get(file.uri);
  if (!landing) {
    // Its tile went first: nothing will send this copy.
    deleteVideoFile(file.uri);
    return;
  }
  landings.delete(file.uri);
  const photo = landed(file, landing.name);
  if (landing.key) stagedPhotos.draw(landing.key, photo);
  landing.land(photo);
}

function onFail({ uri, reason }: LibraryFailure): void {
  const landing = landings.get(uri);
  if (!landing) return;
  landings.delete(uri);
  const ended = new PickEndedError(
    WORDS[reason](landing.name ? "video" : "photo"),
  );
  // By its reason alone: the library's own words can hold a file's path.
  recordUploadFailure(ended);
  landing.fail(ended);
}

let heard: (() => void) | null = null;

/** Hears of every file from the first pick on, for as long as Frapp runs. */
function hearLibraryFiles(): void {
  heard ??= listenForLibraryFiles({ onReady, onFail });
}

const NONE: ReadonlyMap<string, string> = new Map();

export function useLibraryPicks({
  conversation,
  channelId,
  forThread,
  photos,
  addPhotos,
  removePhoto,
}: {
  /** What the box's photos wait under (`useStagedPhotos`). */
  conversation: string;
  channelId: string;
  forThread: boolean;
  photos: readonly StagedPhoto[];
  addPhotos: (photos: NewStagedPhoto[]) => string[];
  removePhoto: (key: string) => void;
}): {
  /** How many the library may hold picked, at least 1. */
  limit: number;
  library: RefObject<PhotoLibraryRef | null>;
  onPick: (picks: LibraryPick[]) => void;
  onUnpick: (ids: string[]) => void;
  /** The library came up. */
  opened: () => void;
  /** It went away: the visit is recorded, once. */
  closed: () => void;
} {
  const requestUrls = useRequestChatUploadUrls().mutateAsync;
  const userId = useChatScope()?.userId ?? null;
  const scope = userId ? stagedPhotosScope(userId, conversation) : null;
  const library = useRef<PhotoLibraryRef | null>(null);

  // The library's picks that have a tile, by its id for each: drawn from the
  // state, and read at a tap from the ref.
  const [mine, setMine] = useState(NONE);
  const mineNow = useRef(new Map<string, string>());
  const inBox = useRef(new Set<string>());
  const setPicks = useCallback(
    (change: (picks: Map<string, string>) => void) => {
      change(mineNow.current);
      setMine(new Map(mineNow.current));
    },
    [],
  );

  const photosNow = useRef(photos);
  useEffect(() => {
    photosNow.current = photos;
  }, [photos]);

  const visit = useRef<{ at: number; count: number; videos: number } | null>(
    null,
  );
  const onPick = useCallback(
    (picks: LibraryPick[]) => {
      hearLibraryFiles();
      // Counted at the tap: others may have come in since the last draw.
      const held = Math.max(
        photosNow.current.length,
        stagedPhotosIn(scope).length,
      );
      const taken = picks.slice(0, Math.max(0, CHAT_PHOTO_LIMIT - held));
      const over = picks.slice(taken.length);
      if (over.length > 0) {
        void library.current?.deselect(over.map(({ id }) => id));
        errorToast({
          line: COMPOSER_WORDS.tooMany(CHAT_PHOTO_LIMIT),
          track: "composer-attach: too many",
        });
      }
      if (taken.length === 0) return;
      const staged = taken.map((pick) => {
        const removed = new AbortController();
        const landing: Landing = {
          land: () => {},
          fail: () => {},
          key: null,
          name: pick.kind === "video" ? newVideoName() : null,
        };
        const file = new Promise<PickedChatPhoto>((resolve, reject) => {
          landing.land = resolve;
          landing.fail = reject;
        });
        landings.set(pick.uri, landing);
        return {
          ...waiting(pick, landing.name),
          upload: chatUpload(channelId, file, requestUrls, {
            net: chatNetworkState,
            forThread,
            removed: removed.signal,
            video: pick.kind === "video",
            draw: (now) => {
              if (landing.key) stagedPhotos.draw(landing.key, now);
            },
          }),
          cancel: () => {
            removed.abort();
            // Only one still on its way: a sent tile is never cancelled, and
            // a file that has landed is its upload's.
            if (landings.get(pick.uri) !== landing) return;
            landings.delete(pick.uri);
            dropLibraryFile(pick.uri);
          },
        } satisfies NewStagedPhoto;
      });
      const keys = addPhotos(staged);
      if (keys.length !== taken.length) {
        // The box took none (its member has gone): the library forgets them.
        void library.current?.deselect(taken.map(({ id }) => id));
        return;
      }
      setPicks((now) => {
        taken.forEach((pick, index) => {
          const landing = landings.get(pick.uri);
          if (landing) landing.key = keys[index]!;
          now.set(pick.id, keys[index]!);
        });
      });
      if (visit.current) {
        visit.current.count += taken.length;
        visit.current.videos += taken.filter(
          ({ kind }) => kind === "video",
        ).length;
      }
    },
    [addPhotos, channelId, forThread, requestUrls, scope, setPicks],
  );

  const onUnpick = useCallback(
    (ids: string[]) => {
      const keys = ids.flatMap((id) => mineNow.current.get(id) ?? []);
      if (keys.length === 0) return;
      setPicks((now) => {
        for (const id of ids) now.delete(id);
      });
      if (visit.current) {
        const videos = photosNow.current.filter(
          ({ key, video }) => keys.includes(key) && !!video,
        ).length;
        visit.current.count = Math.max(0, visit.current.count - keys.length);
        visit.current.videos = Math.max(0, visit.current.videos - videos);
      }
      for (const key of keys) removePhoto(key);
    },
    [removePhoto, setPicks],
  );

  // A tile that has left the box (taken off, sent, refused) loses its number.
  // Only one the box was seen to hold: a tap can land between two draws.
  useEffect(() => {
    const keys = new Set(photos.map(({ key }) => key));
    const left = [...mineNow.current].filter(
      ([, key]) => !keys.has(key) && inBox.current.has(key),
    );
    for (const key of keys) inBox.current.add(key);
    if (left.length === 0) return;
    for (const [, key] of left) inBox.current.delete(key);
    setPicks((now) => {
      for (const [id] of left) now.delete(id);
    });
    void library.current?.deselect(left.map(([id]) => id));
  }, [photos, setPicks]);

  const opened = useCallback(() => {
    visit.current ??= { at: Date.now(), count: 0, videos: 0 };
  }, []);
  const closed = useCallback(() => {
    const ended = visit.current;
    if (!ended) return;
    visit.current = null;
    recordLibraryVisit(forThread ? "thread" : "chat", ended.at, ended);
  }, [forThread]);
  // Leaving the screen closes it too.
  useEffect(() => closed, [closed]);

  const limit = useMemo(() => {
    if (Platform.OS === "android") return CHAT_PHOTO_LIMIT;
    const own = new Set(mine.values());
    const elsewhere = photos.filter(({ key }) => !own.has(key)).length;
    return Math.max(1, CHAT_PHOTO_LIMIT - elsewhere);
  }, [mine, photos]);

  return { limit, library, onPick, onUnpick, opened, closed };
}

/** Test seam: no file is on its way, and nothing listens. */
export function resetLibraryPicksForTests(): void {
  landings.clear();
  heard?.();
  heard = null;
}
