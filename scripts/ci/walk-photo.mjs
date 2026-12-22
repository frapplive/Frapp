#!/usr/bin/env node
// The photos the emulator walk sends (#8707), shaped like the ones a phone's
// camera takes: 12-megapixel JPEGs of a few megabytes, with the time and place
// a camera writes into them.
//
//   node scripts/ci/walk-photo.mjs <out.jpg>...
import sharp from "sharp";
import { isInvokedDirectly } from "./lib/invoked-directly.mjs";

export const WALK_PHOTO = { width: 4032, height: 3024 };

export async function writeWalkPhoto(out) {
  const { width, height } = WALK_PHOTO;
  // Grain, or a flat picture would compress to nothing and upload in no time.
  await sharp({ create: { width, height, channels: 3, noise: { type: "gaussian", mean: 128, sigma: 12 } } })
    .jpeg({ quality: 85 })
    .withExif({
      IFD0: { Make: "Frapp", Model: "Walk" },
      IFD2: { DateTimeOriginal: "2026:12:22 11:48:06" },
      IFD3: { GPSLatitudeRef: "N", GPSLatitude: "42/1 43/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "73/1 40/1 0/1" },
    })
    .toFile(out);
}

if (isInvokedDirectly(import.meta.url)) {
  const outs = process.argv.slice(2);
  if (outs.length === 0) {
    console.error("usage: walk-photo.mjs <out.jpg>...");
    process.exit(2);
  }
  await Promise.all(outs.map(writeWalkPhoto));
}
