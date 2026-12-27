"use client";

import { useEffect, useRef } from "react";
import {
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
  chatBackgroundPaints,
  type ChatBackgroundLayer,
  type ChatBackgroundPickedKey,
  type ConversationBackground,
} from "@repo/chat-core/chat-backgrounds";
import {
  chatBackgroundCss,
  chatBackgroundSnowTile,
} from "@repo/chat-core/chat-background-css";
import { useChapterLetters } from "@repo/hooks/conversation-background";
import { color } from "@repo/theme/tokens";
import { usePrefersReducedMotion } from "@repo/ui/web/reduced-motion";

/**
 * The built-in paints in the new look: the shared ones, with Plain as this
 * look's own ground, the phone's too, so the phone's AA guard
 * (`apps/mobile/frapp/chat/chat-background-contrast.spec.ts`, over the same
 * tokens) measures every pixel web draws here.
 */
const PAINTS = chatBackgroundPaints(color.ground);

const MS_IN_SECOND = 1000;

type SnowLayer = Extract<ChatBackgroundLayer, { kind: "snow" }>;

/**
 * A conversation's background on web (#7590), filling its positioned parent
 * behind the messages and taking no pointer. The paints are the shared ones
 * as CSS (`@repo/chat-core/chat-background-css`); a photo sits blurred
 * under a scrim of this look's ground, overscanned so the blur's soft edge
 * never shows at the sides.
 */
export function ChatBackground({
  background,
}: {
  background: ConversationBackground | null;
}) {
  if (!background) return null;
  if (background.kind === "photo") {
    return (
      <div
        aria-hidden="true"
        data-chat-background="photo"
        className="fr:pointer-events-none fr:absolute fr:inset-0 fr:overflow-hidden fr:bg-ground"
      >
        <div
          data-slot="chat-background-image"
          className="fr:absolute fr:-inset-12 fr:bg-cover fr:bg-center"
          style={{
            backgroundImage: `url("${background.url}")`,
            filter: `blur(${CHAT_BACKGROUND_PHOTO_BLUR_PX}px)`,
          }}
        />
        <div
          data-slot="chat-background-scrim"
          className="fr:absolute fr:inset-0 fr:bg-ground"
          style={{ opacity: CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA }}
        />
      </div>
    );
  }
  return <Paint paintKey={background.key} />;
}

function Paint({ paintKey }: { paintKey: ChatBackgroundPickedKey }) {
  const paint = PAINTS[paintKey];
  const letters = useChapterLetters();
  const snow = paint.layers.find(
    (layer): layer is SnowLayer => layer.kind === "snow",
  );
  // The snow is its own moving layer (`Snowfall`), not part of the paint.
  const css = chatBackgroundCss(paint, letters, { snow: false });
  return (
    <div
      aria-hidden="true"
      data-chat-background={paintKey}
      className="fr:pointer-events-none fr:absolute fr:inset-0 fr:overflow-hidden"
      style={css}
    >
      {snow ? <Snowfall layer={snow} /> : null}
    </div>
  );
}

/**
 * The season's snow, drifting down one tile every `fallSeconds`, the pace
 * every renderer draws. Its own layer, one tile taller than the
 * conversation so the tile drifting in at the top is already drawn, moved by
 * a transform alone, so the browser composites it without repainting the
 * messages. It holds still for someone who asked for less motion.
 */
function Snowfall({ layer }: { layer: SnowLayer }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const node = ref.current;
    if (reduced || !node || typeof node.animate !== "function") return;
    const fall = node.animate(
      [
        { transform: "translateY(0)" },
        { transform: `translateY(${layer.tile}px)` },
      ],
      {
        duration: layer.fallSeconds * MS_IN_SECOND,
        iterations: Infinity,
        easing: "linear",
      },
    );
    return () => fall.cancel();
  }, [reduced, layer.tile, layer.fallSeconds]);
  return (
    <div
      ref={ref}
      data-slot="chat-background-snowfall"
      className="fr:absolute fr:inset-x-0 fr:bottom-0 fr:will-change-transform"
      style={{
        top: -layer.tile,
        backgroundImage: chatBackgroundSnowTile(layer),
        backgroundSize: `${layer.tile}px ${layer.tile}px`,
      }}
    />
  );
}
