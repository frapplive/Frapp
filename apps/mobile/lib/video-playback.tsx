import { useEffect, useRef, useState } from "react";
import { Platform, type StyleProp, type ViewStyle } from "react-native";
import * as Sentry from "@sentry/react-native";
import {
  isPlayableVideo,
  playableVideoExtension,
} from "@repo/chat-core/attachments";
import { recordOpening } from "@repo/hooks/file-opened";
import { createIsolatedModule } from "./isolated-module";
import { requireVideoPlayback } from "./video-playback-module";
import type { VideoPlaybackModule } from "./video-playback-types";

/**
 * Isolation module for `expo-video`, which plays a chat video in the photo
 * viewer (#9544).
 *
 * The package came with app version 0.21.0. A build from before it has no
 * native module, and the web export can't evaluate it, so it is reached only
 * through this file, behind the platform split in `video-playback-module.ts`
 * / `video-playback-module.native.ts`. Without it a video is a file row, as
 * it was before.
 */
const videoPlayback = createIsolatedModule<VideoPlaybackModule>({
  packageName: "expo-video",
  whenUnavailable: "a chat video opens as a file.",
  load: requireVideoPlayback,
});

export const setVideoPlaybackLoaderForTests = videoPlayback.setLoaderForTests;

/** Whether this build plays videos at all. */
export const canPlayVideos = (): boolean => videoPlayback.load() !== null;

/**
 * Whether this phone plays an attachment of this type in the viewer: what
 * chat takes as a video (`isPlayableVideo`), on a build with the player.
 * iOS's player has no WebM decoder, so one stays a file there; Android's
 * plays it.
 */
export function playsVideo(contentType: string | null): boolean {
  if (!isPlayableVideo(contentType)) return false;
  if (Platform.OS === "ios" && playableVideoExtension(contentType) === "webm") {
    return false;
  }
  return canPlayVideos();
}

type PlaybackProps = {
  /** Its signed link. The player keeps the one it started with. */
  uri: string;
  /** Its declared type, for the record of how playing it went. */
  contentType: string | null;
  /** What a screen reader hears for it. */
  label: string;
  /** It was pressed to play, so it starts by itself. */
  autoPlay: boolean;
  /** A fresh link, or null when there is none: asked once when it fails. */
  refresh?: () => Promise<string | null>;
  /** It can't be played, with a fresh link or without. */
  onFailed: () => void;
  style?: StyleProp<ViewStyle>;
};

/**
 * A video playing in the viewer, with the phone's own controls, at its own
 * shape. It draws nothing on a build without the player.
 *
 * - **Sound** is `expo-video`'s default, which is what WhatsApp and Photos
 *   do: it plays with the silent switch on (iOS's `playback` session), and
 *   other apps' audio stops while it has sound (`audioMixingMode` `auto`).
 * - **It stops when it is left.** The player is this component's own, so the
 *   viewer unmounting it (another page, or closed) releases it. Nothing
 *   plays in the background or in a picture-in-picture window.
 * - **A link that expired.** The link is signed for an hour, and a video
 *   left paused outlives it. When the player stops on an error it asks
 *   `refresh` once and goes on from where it was, as web's `ViewerVideo`
 *   does; with no fresh link, the same one, or a second failure, it says so
 *   (`onFailed`), and the viewer's Save and Share still have the file.
 * - **How it went** is recorded as the viewer's other files are
 *   (`file-opened`), and a video that can't be played goes to Sentry with
 *   the player's own reason.
 */
export function VideoPlayback(props: PlaybackProps) {
  const video = videoPlayback.load();
  return video ? <Player video={video} {...props} /> : null;
}

function Player({
  video: { useVideoPlayer, VideoView },
  uri,
  contentType,
  label,
  autoPlay,
  refresh,
  onFailed,
  style,
}: PlaybackProps & { video: VideoPlaybackModule }) {
  // A refetch that mints a new link never restarts what is playing.
  const [first] = useState(uri);
  const player = useVideoPlayer({ uri: first }, (made) => {
    if (autoPlay) made.play();
  });
  const [record] = useState(() =>
    recordOpening({
      way: "viewer",
      from: "chat",
      type: playableVideoExtension(contentType) ?? undefined,
    }),
  );
  const latest = useRef({ refresh, onFailed });
  useEffect(() => {
    latest.current = { refresh, onFailed };
  }, [refresh, onFailed]);

  useEffect(() => {
    let here = true;
    let playing = first;
    // Where it stopped when it failed: set while the one retry runs.
    let retry: { at: number } | null = null;
    const fail = (reason: string) => {
      if (!here) return;
      record.failed(retry ? "after-fresh-link" : "playback");
      Sentry.captureMessage("A chat video couldn't be played", {
        level: "warning",
        fingerprint: ["expo-video", "chat-video"],
        tags: { "video.type": playableVideoExtension(contentType) ?? "none" },
        extra: { reason, retried: retry !== null },
      });
      latest.current.onFailed();
    };
    const status = player.addListener("statusChange", (change) => {
      if (!here) return;
      if (change.status === "readyToPlay") record.shown();
      if (change.status !== "error") return;
      const reason = change.error?.message ?? "unknown";
      const ask = latest.current.refresh;
      if (retry || !ask) {
        fail(reason);
        return;
      }
      const at = player.currentTime;
      retry = { at };
      void ask()
        .then(async (fresh) => {
          if (!here) return;
          if (!fresh || fresh === playing) {
            fail(reason);
            return;
          }
          playing = fresh;
          await player.replaceAsync({ uri: fresh });
          if (!here) return;
          if (at > 0) player.currentTime = at;
          // It was playing, or pressed to, when it failed.
          player.play();
        })
        .catch(() => fail(reason));
    });
    const plays = player.addListener("playingChange", ({ isPlaying }) => {
      if (isPlaying) retry = null;
    });
    return () => {
      here = false;
      status.remove();
      plays.remove();
      record.left();
    };
  }, [player, first, record, contentType]);

  return (
    <VideoView
      player={player}
      style={style}
      nativeControls
      contentFit="contain"
      allowsPictureInPicture={false}
      // A texture moves with the viewer's drag and sits under its glass;
      // Android's default surface is drawn apart from the views around it.
      surfaceType="textureView"
      accessibilityLabel={label}
    />
  );
}
