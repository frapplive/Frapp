/**
 * How two decoded pictures differ, for the phone picture check (#8381).
 * Pure: it takes and returns plain `{ width, height, data }` (RGBA bytes),
 * so its test needs no PNG library.
 *
 * Two differences are not a changed screen, and nothing on the simulator
 * stops either:
 *
 *   - Blur. The simulator draws a blurred bar one of two ways, each exact
 *     from run to run, and the two are 2 levels of 255 apart at most (#8446:
 *     the plus menu's header and composer bar, about 24,000 pixels, on pull
 *     requests that change no phone code). So a pixel within FAINT_LEVELS of
 *     the approved one on every channel is the same pixel. Nobody can see a
 *     difference that small, and a changed word, icon, colour or position
 *     differs by far more wherever it has an edge.
 *   - The text cursor, which fades in and out (hiding it in the picture
 *     build hung the app under Maestro). A screen with the cursor in
 *     it is taken three times (`<name>.png`, `<name>~2.png`, `<name>~3.png`)
 *     and may have more than one approved look (`<name>~<anything>.png`):
 *     any take equal to any look matches. And a difference that is only the
 *     cursor counts as the same: every changed pixel inside one strip at most
 *     CURSOR_WIDE wide and CURSOR_TALL tall (a line of text's height), and a
 *     fair share of them tinted blue like the cursor. A changed word or icon
 *     is wider than that, or not blue.
 */
const FAINT_LEVELS = 2;
export const CURSOR_WIDE = 8;
export const CURSOR_TALL = 48;

const tinted = (d, i) => d[i + 2] > d[i] + 40 && d[i + 2] > d[i + 1] + 20;

/**
 * Changed pixels between two decoded pictures, a picture marking them (the
 * first one dimmed, the changed pixels in red), and whether the change is
 * only the cursor. Two sizes differ everywhere: `changed` is Infinity.
 */
export function difference(a, b) {
  if (a.width !== b.width || a.height !== b.height) return { changed: Infinity, marked: null, cursorOnly: false };
  const marked = { width: a.width, height: a.height, data: Buffer.alloc(a.data.length) };
  let changed = 0;
  let blue = 0;
  let [left, right, top, bottom] = [Infinity, -1, Infinity, -1];
  for (let i = 0; i < a.data.length; i += 4) {
    const same =
      Math.abs(a.data[i] - b.data[i]) <= FAINT_LEVELS &&
      Math.abs(a.data[i + 1] - b.data[i + 1]) <= FAINT_LEVELS &&
      Math.abs(a.data[i + 2] - b.data[i + 2]) <= FAINT_LEVELS &&
      Math.abs(a.data[i + 3] - b.data[i + 3]) <= FAINT_LEVELS;
    if (same) {
      marked.data[i] = a.data[i] >> 2;
      marked.data[i + 1] = a.data[i + 1] >> 2;
      marked.data[i + 2] = a.data[i + 2] >> 2;
    } else {
      changed += 1;
      const x = (i / 4) % a.width;
      const y = Math.floor(i / 4 / a.width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (tinted(a.data, i) || tinted(b.data, i)) blue += 1;
      marked.data[i] = 255;
      marked.data[i + 1] = 0;
      marked.data[i + 2] = 0;
    }
    marked.data[i + 3] = 255;
  }
  const cursorOnly =
    changed > 0 && right - left < CURSOR_WIDE && bottom - top < CURSOR_TALL && blue * 4 >= changed;
  return { changed, marked, cursorOnly };
}

/** Whether a take shows the same screen as an approved look. */
export function sameScreen(look, take) {
  const d = difference(look, take);
  return d.changed === 0 || d.cursorOnly;
}
