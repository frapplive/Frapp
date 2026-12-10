import type { CSSProperties } from "react";
import { parseHex } from "@repo/color";
import {
  CHAT_BACKGROUND_PAINTS,
  type ChatBackgroundBuiltInKey,
  type ChatBackgroundLayer,
} from "@repo/theme/chat-backgrounds";

/**
 * A chat background's paint as CSS (#3973), from `@repo/theme/chat-backgrounds`
 * so web and the phone draw one paint. The thread behind a channel's messages
 * (`components/chat/chat-background.tsx`) and Settings › Chapter › Chat's
 * picker (`frapp/settings/chat-background.tsx`) both draw with it, so a
 * swatch is what members see.
 */

function rgba(hex: string, alpha: number): string {
  const { r, g, b } = parseHex(hex) ?? { r: 0, g: 0, b: 0 };
  return `rgba(${r},${g},${b},${alpha})`;
}

function lettersTile(
  layer: Extract<ChatBackgroundLayer, { kind: "letters" }>,
  letters: string,
): string {
  const safe = letters.replace(/[<>&"']/g, "");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layer.width}" height="${layer.height}">` +
    `<text x="10" y="40" font-family="Georgia,serif" font-size="${layer.fontSize}" fill="${layer.color}" fill-opacity="${layer.alphas[0]}" letter-spacing="2">${safe}</text>` +
    `<text x="85" y="88" font-family="Georgia,serif" font-size="${layer.fontSize}" fill="${layer.color}" fill-opacity="${layer.alphas[1]}" letter-spacing="2">${safe}</text>` +
    `</svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export function snowTile(
  layer: Extract<ChatBackgroundLayer, { kind: "snow" }>,
): string {
  const flakes = layer.flakes
    .map(
      (f) =>
        `<circle cx="${f.x}" cy="${f.y}" r="${f.r}" fill="${layer.color}" fill-opacity="${layer.alpha}"/>`,
    )
    .join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${layer.tile}" height="${layer.tile}">${flakes}</svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

/**
 * The paint as CSS. CSS stacks the first image on top, so the layers go in
 * reversed. `snow: false` leaves the snow out, for the thread, which draws it
 * as its own moving layer; a swatch keeps it, still.
 */
export function paintStyle(
  key: ChatBackgroundBuiltInKey,
  letters: string,
  { snow = true }: { snow?: boolean } = {},
): CSSProperties {
  const paint = CHAT_BACKGROUND_PAINTS[key];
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
        images.push(snowTile(layer));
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
