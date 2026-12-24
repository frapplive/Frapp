"use client";

import { useMemo } from "react";
import { linkPicture } from "@repo/house-scene/link-picture";
import type { HouseView } from "@repo/house-scene/view";

/**
 * The top of the chapter's own house, with its letters on the flag, as the
 * link's picture shows it. It fills what the card gives it, from the top.
 */
export function LinkPicture({
  house: { accent, letters },
}: {
  house: Pick<HouseView, "accent" | "letters">;
}) {
  const drawn = useMemo(
    () => linkPicture({ accent, letters }),
    [accent, letters],
  );
  const { width, height } = drawn;
  return (
    <div
      aria-hidden="true"
      className="fr:absolute fr:inset-0 fr:overflow-hidden"
    >
      {drawn.paint.map(({ box, colour }) => (
        <div
          key={box.top}
          className="fr:absolute"
          style={{ ...box, backgroundColor: colour }}
        />
      ))}
      {/* eslint-disable-next-line @next/next/no-img-element -- a data URL. */}
      <img
        src={drawn.picture}
        alt=""
        className="fr:absolute fr:top-0 fr:left-0 fr:max-w-none"
        style={{ width, height }}
      />
      {drawn.letters.map(({ box, colour, text }) => (
        <span
          key={box.top}
          className="fr:absolute fr:text-center fr:leading-none fr:font-bold fr:whitespace-nowrap"
          style={{
            ...box,
            color: colour,
            fontSize: box.height,
          }}
        >
          {text}
        </span>
      ))}
    </div>
  );
}
