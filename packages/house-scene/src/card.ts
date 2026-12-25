/**
 * The house as the picture an invite link shows (`apps/web/app/join-card`). A
 * server puts that together with no canvas to draw on, so the street is drawn
 * ahead of time, in the page `scripts/build-card.cjs` wraps this in.
 *
 * A chapter's street is drawn once for every colour there is: clear where its
 * colour shows, by as much as it does, so whatever is painted under it comes
 * through with the folds of the flag and the light at the door still over it.
 * Its letters go on top, as text.
 */
import { aim } from "./camera";
import { PAPER } from "./draw/colours";
import { type Point, Stage } from "./draw/stage";
import { picture } from "./picture";
import { Photos } from "./room/photos";
import { SceneState } from "./state";
import { FLAG } from "./street/flag";
import { DOOR, SEAL } from "./street/front";
import type { HouseFrame } from "./view";

type Box = { x: number; y: number; width: number; height: number };

/** Where a chapter's own letters go, in dots of the picture. */
type CardLetters = {
  /** Their middle, across. */
  x: number;
  /** The line they stand on, or their middle. */
  y: number;
  from: "line" | "middle";
  /** The biggest they may be: up to two of them, and more. */
  two: number;
  more: number;
  /** How far they reach before they are made smaller. */
  room: number;
};

/** A part of the house in the chapter's colour, `shade` toward cream. */
type CardPart = { box: Box; shade: number; letters: CardLetters | null };

type CardLayout = {
  width: number;
  height: number;
  /** Dots to a point. */
  density: number;
  /** The house's unit, in points. */
  unit: number;
  frame: HouseFrame;
};

declare global {
  interface Window {
    houseCard?: (layout: CardLayout) => {
      chapter: string;
      frapp: string;
      parts: CardPart[];
    };
  }
}

/** The moment it is a picture of, in seconds: the flag is full, and its letters stand level. */
const MOMENT = 6;
/** Drawn this many times too big and brought down, which leaves nothing of the browser's dither. */
const OVER = 4;

function draw(
  { width, height, density, unit, frame }: CardLayout,
  letters: string | null,
  colour: string,
) {
  const canvas = document.createElement("canvas");
  canvas.width = width * density * OVER;
  canvas.height = height * density * OVER;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("This browser has no canvas to draw on.");
  const stage = new Stage(ctx, "Figtree");
  stage.width = width;
  stage.height = height;
  stage.density = density * OVER;
  stage.unit = unit;
  stage.half = (width - frame.left - frame.right) / 2;
  stage.centre = frame.left + stage.half;
  stage.time = MOMENT;
  stage.reduced = true;
  stage.tone = () => colour;
  // The tooth of the paper is noise, and noise is what a PNG can't make small.
  stage.grain = document.createElement("canvas");
  const state = new SceneState();
  state.letters = letters;
  state.frame = frame;
  const parts = { stage, state, photos: new Photos(() => undefined) };
  ctx.setTransform(stage.density, 0, 0, stage.density, 0, 0);
  aim(parts);
  picture(parts);
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  return { stage, data };
}

/** A picture brought down to its size: each dot is the middling of those it is made of. */
function shrink(from: Uint8ClampedArray, width: number): Float32Array {
  const wide = width * OVER;
  const to = new Float32Array(from.length / OVER / OVER);
  for (let i = 0; i < from.length; i++) {
    const dot = i >> 2;
    const x = Math.floor((dot % wide) / OVER);
    const y = Math.floor(dot / wide / OVER);
    to[(y * width + x) * 4 + (i & 3)]! += from[i]! / OVER / OVER;
  }
  return to;
}

/**
 * As a PNG. A dot within a single step of the one before it takes that one's
 * colour: nobody can see it, and it makes the picture a third smaller.
 */
function print(dots: Float32Array, width: number): string {
  const image = new ImageData(width, dots.length / 4 / width);
  const { data } = image;
  data.set(dots);
  for (let i = 4; i < data.length; i += 4) {
    if (i % (width * 4) === 0 || data[i + 3] !== data[i - 1]) continue;
    const near = [0, 1, 2].every(
      (channel) => Math.abs(data[i + channel]! - data[i + channel - 4]!) <= 1,
    );
    if (near) data.copyWithin(i, i - 4, i);
  }
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext("2d")!.putImageData(image, 0, 0);
  return canvas.toDataURL("image/png");
}

/** A house with no letters on it yet, which isn't Frapp's own. */
const UNLETTERED = " ";

window.houseCard = (layout) => {
  const width = layout.width * layout.density;
  const { stage, data } = draw(layout, UNLETTERED, "#000000");
  const dots = shrink(data, width);
  const white = shrink(draw(layout, UNLETTERED, "#ffffff").data, width);

  const inDots = (points: number) => points * layout.density;
  const place = (
    { x, y, width, height }: Box,
    shade: number,
    z: number,
  ): Omit<CardPart, "letters"> => {
    const [left, top, scale] = stage.project([x, y, z]);
    return {
      box: {
        x: inDots(left),
        y: inDots(top),
        width: inDots(width * scale),
        height: inDots(height * scale),
      },
      shade,
    };
  };
  const lettered = (
    [x, y, z]: Point,
    from: CardLetters["from"],
    size: (letters: string) => number,
    room: number,
  ): CardLetters => {
    const [left, top, scale] = stage.project([x, y, z]);
    return {
      x: inDots(left),
      y: inDots(top),
      from,
      two: inDots(size("KT") * scale),
      more: inDots(size("KTG") * scale),
      room: inDots(room * scale),
    };
  };
  const cloth = FLAG.letters;
  const seal = SEAL.letters;
  const parts: CardPart[] = [
    {
      ...place(FLAG.cloth, FLAG.shade, FLAG.z),
      letters: lettered(
        [cloth.x, cloth.y(MOMENT), FLAG.z],
        "line",
        cloth.size,
        cloth.room,
      ),
    },
    {
      ...place(SEAL.disc, SEAL.shade, SEAL.z),
      letters: lettered(
        [seal.x, seal.y, SEAL.z],
        "middle",
        seal.size,
        seal.room,
      ),
    },
    { ...place(DOOR.leaf, DOOR.shade, DOOR.z), letters: null },
  ];

  for (let i = 0; i < dots.length; i += 4) {
    const through = [0, 1, 2].map((c) => white[i + c]! - dots[i + c]!);
    const clear = through.reduce((sum, light) => sum + light, 0) / 3 / 255;
    if (clear < 1 / 255) continue;
    const [x, y] = [(i / 4) % width, Math.floor(i / 4 / width)];
    const painted = parts.some(
      ({ box }) =>
        x > box.x - 1 &&
        x < box.x + box.width &&
        y > box.y - 1 &&
        y < box.y + box.height,
    );
    if (!painted)
      throw new Error(
        `Something at ${x}, ${y} is in the chapter's colour that no part paints.`,
      );
    for (const c of [0, 1, 2]) dots[i + c]! /= 1 - clear;
    dots[i + 3] = (1 - clear) * 255;
  }
  return {
    chapter: print(dots, width),
    frapp: print(shrink(draw(layout, null, PAPER.gold).data, width), width),
    parts,
  };
};
