/**
 * The chat backgrounds (#3973) as the legacy look draws them: the shared
 * paints (`@repo/chat-core/chat-backgrounds`, where they have lived since
 * #6851 so the new tree can read them too) bound to Signet's ground, which
 * is Plain's base and the colour of the scrim over a photo. Legacy web
 * (`apps/web/components/chat/chat-background.tsx`) and the legacy phone chat
 * (`apps/mobile/components/chat/chat-background.tsx`) read this module; the
 * AA guard for this look is
 * `apps/web/components/chat/chat-background-contrast.spec.ts`. Deleted with
 * the legacy look at the cutover's sweep.
 */
import {
  chatBackgroundPaintSamples,
  chatBackgroundPaints,
  chatBackgroundPhotoWorstPixelOn,
  type ChatBackgroundBuiltInKey,
  type ChatBackgroundPaint,
} from "@repo/chat-core/chat-backgrounds";
import { signetDarkTokens } from "./signet";

export {
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
} from "@repo/chat-core/chat-backgrounds";
export type {
  ChatBackgroundBuiltInKey,
  ChatBackgroundLayer,
  ChatBackgroundPaint,
} from "@repo/chat-core/chat-backgrounds";

const GROUND = signetDarkTokens.color.surface.background;

export const CHAT_BACKGROUND_PAINTS: Record<
  ChatBackgroundBuiltInKey,
  ChatBackgroundPaint
> = chatBackgroundPaints(GROUND);

/** Every pixel colour a background can produce at its brightest, for the AA guard. */
export function chatBackgroundSamples(key: ChatBackgroundBuiltInKey): string[] {
  return chatBackgroundPaintSamples(CHAT_BACKGROUND_PAINTS[key]);
}

/** The brightest pixel a photo can produce once the scrim is over it. */
export function chatBackgroundPhotoWorstPixel(): string {
  return chatBackgroundPhotoWorstPixelOn(GROUND);
}
