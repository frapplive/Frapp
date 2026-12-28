import {
  chatBackgroundPaints,
  type ChatBackgroundLayer,
  type ChatBackgroundPaint,
  type ChatBackgroundPickedKey,
  type DrawnChatBackground,
} from "@repo/chat-core/chat-backgrounds";
import { color } from "@repo/theme/tokens";

/** The built-in paints, with Plain as this look's own ground. */
const PAINTS = chatBackgroundPaints(color.ground);

export type SnowLayer = Extract<ChatBackgroundLayer, { kind: "snow" }>;

export type ChatBackgroundProps = {
  /** `null` is plain: nothing is drawn, and the screen's own ground shows. */
  background: DrawnChatBackground | null;
};

/** A built-in's still layers, and its snow, which falls over them. */
export function paintOf(key: ChatBackgroundPickedKey): {
  paint: ChatBackgroundPaint;
  snow: SnowLayer | undefined;
} {
  const paint = PAINTS[key];
  return {
    paint,
    snow: paint.layers.find(
      (layer): layer is SnowLayer => layer.kind === "snow",
    ),
  };
}

const MS_IN_SECOND = 1000;

/** How long the snow takes to fall one tile. */
export const fallTime = (snow: SnowLayer) => snow.fallSeconds * MS_IN_SECOND;
