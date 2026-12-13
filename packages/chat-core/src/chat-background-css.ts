/**
 * A chat background's paint (`./chat-backgrounds`) as CSS, for every web
 * renderer: legacy web's thread and background picker
 * (`apps/web/lib/chat/chat-background-paint.ts` binds it to that look's
 * paints) and the new look's conversation
 * (`apps/web/frapp/chat/chat-background.tsx`). The phone draws the same
 * layers as SVG. One builder, so a swatch, legacy web and the new look can't
 * drift apart.
 */
import { parseHex } from "@repo/color";
import {
  CHAT_BACKGROUND_LETTERS_FACE,
  type ChatBackgroundLayer,
  type ChatBackgroundPaint,
} from "./chat-backgrounds";

/** The CSS a paint becomes; assignable to React's `CSSProperties`. */
export interface ChatBackgroundCss {
  backgroundColor: string;
  backgroundImage?: string;
  backgroundSize?: string;
}

type LettersLayer = Extract<ChatBackgroundLayer, { kind: "letters" }>;
type SnowLayer = Extract<ChatBackgroundLayer, { kind: "snow" }>;

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex) ?? { r: 0, g: 0, b: 0 };
  return `rgba(${r},${g},${b},${alpha})`;
}

function svgUrl(svg: string): string {
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

function lettersTile(layer: LettersLayer, letters: string): string {
  const safe = letters.replace(/[<>&"']/g, "");
  const texts = layer.marks
    .map(
      (mark, at) =>
        `<text x="${mark.x}" y="${mark.y}" font-family="${CHAT_BACKGROUND_LETTERS_FACE},serif" font-size="${layer.fontSize}" fill="${layer.color}" fill-opacity="${layer.alphas[at]}" letter-spacing="${layer.tracking}">${safe}</text>`,
    )
    .join("");
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layer.width}" height="${layer.height}">${texts}</svg>`,
  );
}

/** Snow's tile as a CSS image: its flakes on a square `tile` px wide. */
export function chatBackgroundSnowTile(layer: SnowLayer): string {
  const flakes = layer.flakes
    .map(
      (f) =>
        `<circle cx="${f.x}" cy="${f.y}" r="${f.r}" fill="${layer.color}" fill-opacity="${layer.alpha}"/>`,
    )
    .join("");
  return svgUrl(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layer.tile}" height="${layer.tile}">${flakes}</svg>`,
  );
}

/**
 * The paint as CSS. CSS stacks the first image on top, so the layers go in
 * reversed. `letters` is the chapter's mark for the Letters tile (none is
 * drawn while it is empty). `snow: false` leaves the snow out, for a
 * conversation, which draws it as its own moving layer; a swatch keeps it,
 * still.
 */
export function chatBackgroundCss(
  paint: ChatBackgroundPaint,
  letters: string,
  { snow = true }: { snow?: boolean } = {},
): ChatBackgroundCss {
  const images: string[] = [];
  const sizes: string[] = [];
  for (const layer of paint.layers) {
    switch (layer.kind) {
      case "linear":
        images.push(
          `linear-gradient(${layer.angle}deg, ${layer.stops
            .map((s) => `${s.color} ${s.offset * 100}%`)
            .join(", ")})`,
        );
        sizes.push("auto");
        break;
      case "radial":
        images.push(
          `radial-gradient(${layer.rx * 100}% ${layer.ry * 100}% at ${layer.cx * 100}% ${layer.cy * 100}%, ${rgba(layer.color, layer.alpha)}, transparent ${layer.fade * 100}%)`,
        );
        sizes.push("auto");
        break;
      case "bands":
        images.push(
          `repeating-linear-gradient(0deg, ${layer.colors[0]} 0 ${layer.height}px, ${layer.colors[1]} ${layer.height}px ${layer.height * 2}px)`,
        );
        sizes.push("auto");
        break;
      case "rules": {
        const gap = layer.every - layer.thickness;
        images.push(
          `repeating-linear-gradient(0deg, transparent 0 ${gap}px, ${rgba(layer.color, layer.alpha)} ${gap}px ${layer.every}px)`,
        );
        sizes.push("auto");
        break;
      }
      case "letters":
        if (!letters) break;
        images.push(lettersTile(layer, letters));
        sizes.push(`${layer.width}px ${layer.height}px`);
        break;
      case "snow":
        if (!snow) break;
        images.push(chatBackgroundSnowTile(layer));
        sizes.push(`${layer.tile}px ${layer.tile}px`);
        break;
    }
  }
  return {
    backgroundColor: paint.base,
    backgroundImage: images.length ? images.reverse().join(", ") : undefined,
    backgroundSize: sizes.length ? sizes.reverse().join(", ") : undefined,
  };
}
