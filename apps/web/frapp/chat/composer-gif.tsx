"use client";

import { useAutoplayGifs } from "@repo/hooks";
import { GifStill, useGifHover } from "@repo/ui/web/gif-still";
import { WaitingGif } from "@repo/ui/web/waiting-picture";
import type { ComponentProps } from "react";
import { pictureRowClass, type UnderPictures } from "./composer-uploads";

const PICTURE_CLASS = "fr:block fr:size-full fr:object-cover";

/**
 * The GIF waiting in the box until Send (`WaitingGif`). With Play GIFs
 * automatically off it holds its first frame, as everywhere else, and plays
 * under the pointer or the keyboard's focus.
 */
export function ComposerGif({
  under,
  ...waiting
}: Omit<ComponentProps<typeof WaitingGif>, "still" | "children"> & {
  under: UnderPictures;
}) {
  const autoplay = useAutoplayGifs();
  const { playing, on } = useGifHover();
  const { url, width, height } = waiting.picture;
  return (
    <div data-part="card" className={pictureRowClass(under)}>
      <WaitingGif
        {...waiting}
        still={!autoplay && !playing}
        {...(autoplay ? undefined : on)}
      >
        {/* Keyed by its picture, so a new pick never shows the last one while
            it loads. */}
        {autoplay ? (
          // eslint-disable-next-line @next/next/no-img-element -- the GIF provider's own URL, which Next's image optimiser doesn't load.
          <img key={url} src={url} alt="" className={PICTURE_CLASS} />
        ) : (
          <GifStill
            key={url}
            url={url}
            width={width}
            height={height}
            playing={playing}
            className={PICTURE_CLASS}
          />
        )}
      </WaitingGif>
    </div>
  );
}
