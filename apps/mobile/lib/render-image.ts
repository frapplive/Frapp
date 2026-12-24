// eslint-disable-next-line no-restricted-syntax -- the one place that renders.
import { ImageManipulator, type ImageRef } from "expo-image-manipulator";

/**
 * Hands `work` the picture at `source`, decoded and stood upright, and frees
 * it once `work` is done: a camera's full frame is tens of MB. With `fit`, the
 * picture is brought down so its longer side is at most `edge`; one already
 * that small is left alone.
 *
 * The one place the app renders a picture, because on Android a render is
 * thrown away when its context is let go (expo/expo#50217, not fixed in
 * SDK 57). Nothing in `context.renderAsync()` keeps the context, so a garbage
 * collection while a photo was being decoded lost it (#9010). Releasing it
 * once the render is over holds it until then.
 */
export async function withImage<T>(
  source: string | ImageRef,
  fit: { width: number; height: number; edge: number } | null,
  work: (image: ImageRef) => T | Promise<T>,
): Promise<T> {
  const shrinks = fit && Math.max(fit.width, fit.height) > fit.edge;
  // Drawn already, and small enough: its owner frees it.
  if (typeof source !== "string" && !shrinks) return work(source);
  const context = ImageManipulator.manipulate(source);
  let image: ImageRef;
  try {
    // One side is enough: the manipulator keeps the shape.
    if (shrinks) {
      context.resize(
        fit.width >= fit.height ? { width: fit.edge } : { height: fit.edge },
      );
    }
    image = await context.renderAsync();
  } finally {
    context.release();
  }
  try {
    return await work(image);
  } finally {
    image.release();
  }
}

/** The size the picture at `uri` is drawn at, for one that came without it. */
export function measureImage(
  uri: string,
): Promise<{ width: number; height: number }> {
  return withImage(uri, null, ({ width, height }) => ({ width, height }));
}
