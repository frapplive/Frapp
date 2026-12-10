"use client";

import { useMemo, type CSSProperties, type ReactNode } from "react";
import { useChatBackground, useCurrentChapter } from "@repo/hooks";
import {
  CHAT_BACKGROUND_PAINTS,
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
  type ChatBackgroundBuiltInKey,
  type ChatBackgroundLayer,
} from "@repo/theme/chat-backgrounds";
import { chapterMarkFor } from "@/components/layout/crest-tile";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { paintStyle, snowTile } from "@/lib/chat/chat-background-paint";

/**
 * What sits behind a channel's messages (#3973): its own background, else the
 * chapter default, else plain. Drawn from `@repo/theme/chat-backgrounds` so web
 * and mobile can't drift; every built-in and the photo scrim are measured AA
 * against the thread's text tokens in `chat-background-contrast.spec.ts`.
 *
 * Fills its positioned parent and sits behind it (`-z-10` in an `isolate`
 * parent), so the thread itself needs no change. Until the read resolves, and
 * on any failure, it draws plain: a background is decoration and never holds
 * up the thread.
 */
export function ChatBackground({ channelId }: { channelId: string | null }) {
  const { data } = useChatBackground(channelId);
  const letters = useChapterLetters();

  // An unknown key (a newer API than this bundle) draws plain, never throws.
  // `paint`: Holiday drawn as Hanukkah on its dates (#6521).
  const stored = data?.paint ?? "plain";
  const key =
    stored === "photo" || stored in CHAT_BACKGROUND_PAINTS ? stored : "plain";
  if (key === "photo") {
    if (!data?.photo_url) return <Layer style={paintStyle("plain", letters)} />;
    return (
      <div
        aria-hidden="true"
        data-chat-background="photo"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden bg-background"
      >
        {/* Overscanned so the blur's soft edge never shows at the column's sides. */}
        <div
          className="absolute -inset-12 bg-cover bg-center"
          style={{
            backgroundImage: `url("${data.photo_url}")`,
            filter: `blur(${CHAT_BACKGROUND_PHOTO_BLUR_PX}px)`,
          }}
        />
        <div
          className="absolute inset-0 bg-background"
          style={{ opacity: CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA }}
        />
      </div>
    );
  }
  const snow = snowLayerOf(key);
  return (
    <Layer style={paintStyle(key, letters, { snow: false })} keyName={key}>
      {snow ? <Snowfall layer={snow} /> : null}
    </Layer>
  );
}

function snowLayerOf(
  key: ChatBackgroundBuiltInKey,
): Extract<ChatBackgroundLayer, { kind: "snow" }> | undefined {
  return CHAT_BACKGROUND_PAINTS[key].layers.find(
    (layer): layer is Extract<ChatBackgroundLayer, { kind: "snow" }> =>
      layer.kind === "snow",
  );
}

/**
 * Holiday's snow (#6149), drifting down one tile every `fallSeconds`. Its own
 * layer, one tile taller than the column, moved by `transform` alone, so the
 * browser composites it without repainting the thread. Still under reduced
 * motion (`.chat-snowfall` in `globals.css`).
 */
function Snowfall({
  layer,
}: {
  layer: Extract<ChatBackgroundLayer, { kind: "snow" }>;
}) {
  return (
    <div
      data-chat-snowfall=""
      className="chat-snowfall absolute inset-x-0 bottom-0"
      style={
        {
          top: -layer.tile,
          backgroundImage: snowTile(layer),
          backgroundSize: `${layer.tile}px ${layer.tile}px`,
          "--snowfall-distance": `${layer.tile}px`,
          "--snowfall-duration": `${layer.fallSeconds}s`,
        } as CSSProperties
      }
    />
  );
}

/** The chapter's mark (letters, else initials), for the Letters background. */
export function useChapterLetters(): string {
  const activeChapterId = useChapterStore((s) => s.activeChapterId);
  const { data: chapter } = useCurrentChapter({
    chapterId: activeChapterId,
    enabled: !!activeChapterId,
  });
  return useMemo(
    () => (chapter ? chapterMarkFor(chapter).text : ""),
    [chapter],
  );
}

function Layer({
  style,
  keyName = "plain",
  children,
}: {
  style: CSSProperties;
  keyName?: string;
  children?: ReactNode;
}) {
  return (
    <div
      aria-hidden="true"
      data-chat-background={keyName}
      className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      style={style}
    >
      {children}
    </div>
  );
}
