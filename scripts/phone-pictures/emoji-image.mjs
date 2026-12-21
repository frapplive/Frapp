/**
 * The emoji images, for the phone picture check's replay server (#8446).
 *
 * The app draws every emoji as Google's Noto image, fetched from the web
 * app's own address at `/emoji/<version>/<name>.png` (#6735,
 * `@repo/chat-core/emoji-image`; `apps/mobile/frapp/ui/emoji.tsx`). Its place
 * is empty while the image loads, and the system's glyph is drawn when it
 * can't load. The check's build had no web address set, so it asked
 * production, over the runner's network, for each one: on a slow answer the
 * reaction pills were photographed blank, and on a failed one with Apple's
 * emoji (1216 changed pixels in `channel.png`, the same count on #8435,
 * #8482, #8518 and #8531).
 *
 * The check now points the app's web address at the replay server's API
 * port, and the images come from the installed `emoji-datasource-google`:
 * the files web copies into `public/emoji/` and serves, named the same way
 * (`apps/web/scripts/copy-emoji-images.mjs`).
 */
import { join } from "node:path";

/** `{ version, name }` when a path asks for an emoji image, else null. */
export function emojiImageRequest(pathname) {
  const asked = pathname.match(/^\/emoji\/([^/]+)\/([0-9a-f]+(?:-[0-9a-f]+)*)\.png$/);
  return asked ? { version: asked[1], name: asked[2] } : null;
}

/**
 * The installed image for a request, or null: another version of the set,
 * or an emoji it lacks. `installed` is `{ version, images, dir }`: the
 * package's version, its `emojiImages()` and the folder they are in.
 */
export function emojiImageFile({ version, name }, installed) {
  if (version !== installed.version) return null;
  const file = installed.images.get(name);
  return file ? join(installed.dir, file) : null;
}
