/**
 * The picture on the card that stands for an invite link while its founder
 * writes what to say with it: the top of the chapter's own house, with its
 * letters on the flag, as the picture the link is sent with has them
 * (`apps/web/app/join-card`). Drawn ahead of time (`scripts/link-picture.cjs`)
 * and clear where the chapter's colour goes, so an app lays the paint under
 * the picture and the letters over it.
 */
import { inkOn, toneOf } from "./draw/colours";
import drawing from "./link-picture.json";
import type { HouseView } from "./view";

/** In points, from the picture's top left. */
type Box = { left: number; top: number; width: number; height: number };

/** What of a letter's size is over the line it stands on, and what is half of a capital. */
const FIGTREE = { over: 0.85, middle: 0.35 };
/** About how wide one of its capitals is, at a size of 1. */
const CAPITAL = 0.75;

export function linkPicture({
  accent,
  letters,
}: Pick<HouseView, "accent" | "letters">) {
  const tone = toneOf(accent);
  const { width, height, picture, parts } = drawing;
  return {
    width,
    height,
    /** Goes between the two, as a data URL. */
    picture,
    paint: parts.map(({ box, shade }) => ({
      box: { left: box.x, top: box.y, width: box.width, height: box.height },
      colour: tone(shade),
    })),
    /** On the flag and over the door, each as tall as its box and in its middle. */
    letters: parts.flatMap(({ letters: place, shade }) => {
      if (!place || !letters) return [];
      const size = Math.min(
        letters.length > 2 ? place.more : place.two,
        place.room / (letters.length * CAPITAL),
      );
      const line =
        place.from === "line" ? place.y : place.y + FIGTREE.middle * size;
      const box: Box = {
        left: place.x - place.room,
        top: line - FIGTREE.over * size,
        width: place.room * 2,
        height: size,
      };
      return [{ text: letters, colour: inkOn(tone(shade)), box }];
    }),
  };
}
