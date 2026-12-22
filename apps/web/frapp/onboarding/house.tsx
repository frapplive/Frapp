"use client";

import { useEffect, useId, useRef, type RefObject } from "react";
import { useHouseDrawing } from "@repo/hooks/use-house-drawing";
import {
  HOUSE_BREATH,
  HOUSE_FLICKER,
  HOUSE_PLACES,
  HOUSE_SIZE,
  HOUSE_TIMING,
  houseLabel,
  type HouseCounts,
  type HouseDrawing,
  type HouseGradient,
  type HousePaint,
  type HouseState,
} from "@repo/validation/house";
import { ChapterMark } from "../shell/chapter-mark";
import { cn } from "../ui/cn";
import { usePrefersReducedMotion } from "../ui/reduced-motion";
import { pickedAccentStyle } from "./picked-accent";

/** The size `ChapterMark` draws `large` at, scaled to the pediment's circle. */
const MARK = 40;

/**
 * The chapter house (#8609): the front of a house at dusk, with more windows
 * lit as more of the chapter is home and yours beside the door in the
 * chapter's colour. Every onboarding screen carries it. The drawing is
 * `drawHouse` in `@repo/validation`, the phone's and the emails' too; this
 * only paints it, scaled as one piece to `width`.
 *
 * It is decoration that tells a count: nothing waits on its motion, and
 * someone who asks for less motion sees it still, at its last frame. The
 * motion is opacity only, through the Web Animations API, so the browser
 * runs it off the main thread.
 */
export function House({
  counts = null,
  state,
  chapter,
  width = HOUSE_SIZE.width,
  className,
}: {
  /** Who is home (`houseCountsFrom`); none draws the house dark. */
  counts?: HouseCounts | null;
  state: HouseState;
  /** The chapter whose mark stands over the door. */
  chapter?: {
    name: string | null;
    branding?: Record<string, unknown> | null;
    logoUrl?: string | null;
    /** Its colour, on a screen that isn't dressed in it (an invite, a bid). */
    accent?: string | null;
  } | null;
  width?: number;
  className?: string;
}) {
  const drawing = useHouseDrawing(state, counts);
  const reduced = usePrefersReducedMotion();
  const svg = useRef<SVGSVGElement>(null);
  useHouseMotion(svg, drawing, reduced);
  // Two houses on one page (Your chapters) must not share a gradient's id.
  const scope = useId();

  const scale = width / HOUSE_SIZE.width;
  const { mark } = HOUSE_PLACES;
  const greyed = state === "greyed";
  const ownAccent = chapter?.accent
    ? pickedAccentStyle(chapter.accent)
    : undefined;
  const paint = (value: HousePaint | undefined) =>
    value === undefined
      ? "none"
      : typeof value === "string"
        ? value
        : `url(#${scope}${value.gradient})`;
  return (
    <div
      role="img"
      aria-label={houseLabel(state, counts)}
      data-house-state={state}
      className={cn("fr:relative fr:shrink-0", className)}
      style={{
        ...ownAccent,
        width,
        height: HOUSE_SIZE.height * scale,
      }}
    >
      <svg
        ref={svg}
        aria-hidden="true"
        width={width}
        height={HOUSE_SIZE.height * scale}
        viewBox={`0 0 ${HOUSE_SIZE.width} ${HOUSE_SIZE.height}`}
        className="fr:block fr:overflow-visible"
      >
        <defs>
          {drawing.gradients.map((gradient) => (
            <Gradient
              key={gradient.id}
              id={`${scope}${gradient.id}`}
              gradient={gradient}
            />
          ))}
        </defs>
        {drawing.layers.map((layer) => (
          <g key={layer.key} data-house-layer={layer.key}>
            {layer.shapes.map((shape, index) => (
              <path
                key={index}
                d={shape.d}
                // The chapter's accent is a class, so it follows the chapter
                // the frame is dressed in.
                className={cn(
                  shape.fill === "accent" && "fr:fill-accent-primary",
                  shape.stroke === "accent" && "fr:stroke-accent-primary",
                )}
                fill={shape.fill === "accent" ? undefined : paint(shape.fill)}
                stroke={
                  shape.stroke === "accent" ? undefined : paint(shape.stroke)
                }
                strokeWidth={shape.strokeWidth}
                strokeLinejoin="round"
                opacity={shape.opacity}
              />
            ))}
          </g>
        ))}
      </svg>
      {drawing.mark ? (
        <div
          aria-hidden="true"
          className={cn(
            "fr:absolute fr:origin-top-left fr:overflow-hidden fr:rounded-full",
            greyed && "fr:opacity-away fr:grayscale",
          )}
          style={{
            left: mark.x * scale,
            top: mark.y * scale,
            scale: (mark.width * scale) / MARK,
          }}
        >
          <ChapterMark
            name={chapter?.name ?? null}
            branding={chapter?.branding ?? null}
            logoUrl={chapter?.logoUrl ?? null}
            size="large"
            tone={greyed ? "neutral" : "accent"}
          />
        </div>
      ) : null}
    </div>
  );
}

function Gradient({ id, gradient }: { id: string; gradient: HouseGradient }) {
  const stops = gradient.stops.map(({ at, color, opacity }) => (
    <stop key={at} offset={at} stopColor={color} stopOpacity={opacity} />
  ));
  if (gradient.kind === "round")
    return <radialGradient id={id}>{stops}</radialGradient>;
  const across = gradient.kind === "across";
  return (
    <linearGradient
      id={id}
      x1={0}
      y1={0}
      x2={across ? 1 : 0}
      y2={across ? 0 : 1}
    >
      {stops}
    </linearGradient>
  );
}

const FLICKER: Keyframe[] = HOUSE_FLICKER.at.map((offset, index) => ({
  offset,
  opacity: HOUSE_FLICKER.opacity[index],
}));

/**
 * The lights coming on, from each layer's own `motion`. Every animation fills
 * backwards, so a window is dark before its light comes on, and is cancelled
 * when the house changes or leaves, which leaves the still house the markup
 * already draws.
 */
function useHouseMotion(
  svg: RefObject<SVGSVGElement | null>,
  drawing: HouseDrawing,
  reduced: boolean,
) {
  useEffect(() => {
    const root = svg.current;
    if (reduced || !root || typeof root.animate !== "function") return;
    const running = drawing.layers.flatMap(({ key, motion }) => {
      const layer = root.querySelector(`[data-house-layer="${key}"]`);
      if (!motion || !layer) return [];
      const { kind, delay } = motion;
      const duration = HOUSE_TIMING[kind];
      return kind === "breathe"
        ? layer.animate(
            [{ opacity: 1 }, { opacity: HOUSE_BREATH }, { opacity: 1 }],
            {
              duration,
              delay,
              iterations: Infinity,
              easing: "ease-in-out",
            },
          )
        : layer.animate(
            kind === "light" ? FLICKER : [{ opacity: 0 }, { opacity: 1 }],
            { duration, delay, fill: "backwards" },
          );
    });
    return () => {
      for (const animation of running) animation.cancel();
    };
  }, [svg, drawing, reduced]);
}
