/**
 * Frapp's crest, on a post the system wrote (#6133), as today's chat draws
 * it: a bundled image, read the first time a system post is drawn.
 */
export function systemAvatar(): number {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a bundled image is a `require` in React Native.
  return require("../../assets/images/system-avatar.png") as number;
}
