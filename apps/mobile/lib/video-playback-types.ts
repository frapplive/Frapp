import type { ComponentType } from "react";
import type { StyleProp, ViewStyle } from "react-native";

/**
 * The part of `expo-video` the app uses, declared structurally, as
 * `media-library-types.ts` declares its package: a `typeof import` here would
 * put the package back in the web graph (`spec/ui/mobile/README.md` § Run
 * paths).
 */
interface VideoPlayer {
  /** Seconds in. Setting it seeks there. */
  currentTime: number;
  play: () => void;
  pause: () => void;
  /** Loads another link into the same player, off the main thread. */
  replaceAsync: (source: { uri: string }) => Promise<void>;
  addListener: {
    (
      event: "statusChange",
      listener: (change: {
        status: "idle" | "loading" | "readyToPlay" | "error";
        error?: { message: string };
      }) => void,
    ): { remove: () => void };
    (
      event: "playingChange",
      listener: (change: { isPlaying: boolean }) => void,
    ): { remove: () => void };
  };
}

export interface VideoPlaybackModule {
  /** A player released when the component that made it unmounts. */
  useVideoPlayer: (
    source: { uri: string },
    setup?: (player: VideoPlayer) => void,
  ) => VideoPlayer;
  VideoView: ComponentType<{
    player: VideoPlayer;
    style?: StyleProp<ViewStyle>;
    nativeControls?: boolean;
    contentFit?: "contain" | "cover" | "fill";
    allowsPictureInPicture?: boolean;
    surfaceType?: "surfaceView" | "textureView";
    onFirstFrameRender?: () => void;
    accessibilityLabel?: string;
  }>;
}
