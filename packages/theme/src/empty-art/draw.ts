import type { Art, Fade, Glow } from "./shapes";

/** A gradient under the name the shapes that wear it use. */
type DrawnGradient = {
  readonly id: string;
  readonly kind: "fade" | "glow";
  /** Where it ends, for a `fade`; it starts at 0, 0. */
  readonly x2: number;
  readonly y2: number;
  readonly stops: readonly {
    readonly color: string;
    readonly opacity: number;
  }[];
};

/** One element, ready for an app to draw: its attributes are plain values. */
export type DrawnShape = {
  readonly shape: "path" | "rect" | "circle" | "ellipse" | "g";
  readonly attributes: Readonly<Record<string, string | number>>;
  readonly children: readonly DrawnShape[];
};

export type DrawnArt = {
  readonly gradients: readonly DrawnGradient[];
  readonly shapes: readonly DrawnShape[];
};

/**
 * One layer of a picture as an app draws it: its gradients lifted out under
 * ids that start with `name` (a page can hold the same picture twice), its
 * nested parts laid flat, and the + left out unless `plus`.
 */
export function drawArt(art: Art, name: string, plus: boolean): DrawnArt {
  const gradients: DrawnGradient[] = [];
  const worn = (gradient: Fade | Glow): string => {
    const id = `${name}-${gradients.length}`;
    gradients.push({
      id,
      kind: gradient.kind,
      x2: gradient.kind === "fade" ? gradient.x2 : 0,
      y2: gradient.kind === "fade" ? gradient.y2 : 0,
      stops: gradient.stops.map((stop) =>
        typeof stop === "string"
          ? { color: stop, opacity: 1 }
          : { color: stop[0], opacity: stop[1] },
      ),
    });
    return `url(#${id})`;
  };
  const drawn = (part: Art): DrawnShape[] =>
    part.flatMap((node) => {
      if (!("shape" in node)) return drawn(node);
      if (node.plus && !plus) return [];
      const { fill, ...rest } = node.attributes;
      return [
        {
          shape: node.shape,
          attributes: {
            ...(rest as Record<string, string | number>),
            ...(fill === undefined
              ? {}
              : { fill: typeof fill === "string" ? fill : worn(fill) }),
          },
          children: drawn(node.children ?? []),
        },
      ];
    });
  return { shapes: drawn(art), gradients };
}
