import { color, motion } from "@repo/theme/phone";
import Animated, { FadeOut } from "react-native-reanimated";
import { useUi } from "../around/around.phone";
import { phoneLook } from "../look/phone";
import { ProgressRing } from "../progress/progress.phone";
import { Symbol } from "../symbol/symbol.phone";
import { uploadCoverLook } from "./upload-cover.look";
import {
  coverRing,
  markRing,
  type UploadCoverProps,
} from "./upload-cover.model";

const ui = phoneLook(uploadCoverLook);

/**
 * Lies over a picture while it goes up, grey with a ring that fills as it
 * goes, and fades once it is in. One that didn't upload has the symbol that
 * tries it again: the picture under it takes the press, and says so.
 */
export function UploadCover({ shows, progress }: UploadCoverProps) {
  const { reduceMotion } = useUi();
  if (!shows) return null;
  return (
    <Animated.View
      {...ui("cover")}
      exiting={
        reduceMotion ? undefined : FadeOut.duration(motion.standard.duration)
      }
    >
      {shows === "ring" ? (
        <ProgressRing {...coverRing(progress)} />
      ) : shows === "retry" ? (
        <Symbol name="retry" tint={color.bad} />
      ) : null}
    </Animated.View>
  );
}

/** The same for a file with no picture, where its row has its symbol. */
export function UploadMark({ shows, progress }: UploadCoverProps) {
  if (shows === "ring") return <ProgressRing {...markRing(progress)} />;
  const retry = shows === "retry";
  return (
    <Symbol
      name={retry ? "retry" : "attachment"}
      size="small"
      tint={retry ? color.bad : color.textMuted}
    />
  );
}
