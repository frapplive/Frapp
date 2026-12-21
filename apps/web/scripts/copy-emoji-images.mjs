#!/usr/bin/env node
/**
 * Copies Google's Noto emoji images into `public/emoji/<version>/`, so the
 * new look draws every emoji the same on every device from Frapp's own
 * server, never a third party's (#6735).
 *
 * Each file is named by `emojiImageName` in `@repo/chat-core/emoji-image`:
 * its code points in lowercase hex, joined by `-`, without the variation
 * selectors (`emoji-datasource-google` keeps U+FE0F in its own names, so
 * `2764-fe0f.png` is served as `2764.png`). `copy-emoji-images.spec.ts` holds
 * the two to the same names and the same version.
 *
 * Like `public/pdfjs/`, the folder is versioned, so a bump can't leave a
 * stale image under a cached path, and gitignored: the package in
 * node_modules is the only tracked copy, which is why the root `turbo.json`
 * lists `public/emoji/**` as a build output.
 *
 * The images are Apache 2.0 (Noto) and the package that carries them MIT;
 * both notices go into the folder with them, from `emoji-notice.txt`.
 */
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const web = join(here, "..");
const require = createRequire(join(web, "package.json"));
const pkgDir = dirname(require.resolve("emoji-datasource-google/package.json"));
const { version } = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));

/** `emojiImageName` for a `unified` like `2764-FE0F`. */
export function imageName(unified) {
  return unified
    .toLowerCase()
    .split("-")
    .filter((point) => point !== "fe0f" && point !== "fe0e")
    .map((point) => Number.parseInt(point, 16).toString(16))
    .join("-");
}

/** Every image the package has, as [its file, the name it is served by]. */
export function emojiImages() {
  const entries = JSON.parse(readFileSync(join(pkgDir, "emoji.json"), "utf8"));
  const images = new Map();
  const add = (entry) => {
    if (!entry.has_img_google) return;
    const name = imageName(entry.unified);
    const taken = images.get(name);
    if (taken && taken !== entry.image) {
      throw new Error(`two images share the name ${name}: ${taken}, ${entry.image}`);
    }
    images.set(name, entry.image);
  };
  for (const entry of entries) {
    add(entry);
    for (const skin of Object.values(entry.skin_variations ?? {})) add(skin);
  }
  return images;
}

export { version as notoEmojiVersion };

/** The folder the package keeps its images in, at the size Frapp serves. */
export const emojiImageDir = join(pkgDir, "img", "google", "64");

function copy() {
  const outRoot = join(web, "public", "emoji");
  const out = join(outRoot, version);
  // Drop other versions' folders so an old set never lingers in a deploy.
  if (existsSync(outRoot)) {
    for (const entry of readdirSync(outRoot)) {
      if (entry !== version) rmSync(join(outRoot, entry), { recursive: true, force: true });
    }
  }
  mkdirSync(out, { recursive: true });
  const images = emojiImages();
  for (const [name, file] of images) {
    copyFileSync(join(emojiImageDir, file), join(out, `${name}.png`));
  }
  writeFileSync(
    join(out, "NOTICE.txt"),
    `${readFileSync(join(here, "emoji-notice.txt"), "utf8")}\n\n` +
      `--- emoji-datasource-google ${version} ---\n\n` +
      readFileSync(join(pkgDir, "LICENSE"), "utf8"),
  );
  console.log(`copied ${images.size} Noto emoji (emoji-datasource-google ${version}) -> public/emoji/${version}/`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) copy();
