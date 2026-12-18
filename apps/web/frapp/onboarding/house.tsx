"use client";

import { useEffect, useMemo, useRef } from "react";
import {
  blueprintHouseInput,
  houseBuildDuration,
  houseDrawnWidth,
  houseIsEmpty,
  houseIsOutline,
  houseReach,
  houseRoomDelay,
  layoutHouse,
  type HouseInput,
  type HouseLayout,
  type HouseRoom,
  type HouseState,
} from "@repo/validation/house-layout";
import { houseWords } from "@repo/validation";
import { curve, house, motion } from "@repo/theme/tokens";
import { ChapterMark } from "../shell/chapter-mark";
import { cn } from "../ui/cn";
import { Face } from "../ui/face";
import { usePrefersReducedMotion } from "../ui/reduced-motion";

/**
 * The house of rooms (Cutover 4.1, #6559): the chapter drawn as a house, one
 * floor per class with the oldest at the top, a lit room for each member who
 * is home, a dark room for each person invited and not joined yet, the
 * chapter's mark in the gable, and your room by the door in the chapter's
 * colour. Every onboarding screen and the officer checklist carry it
 * (2026-11-30, 5:12 and 5:25 PM). Boards: `L-House2`, `M-Found`,
 * `N-InviteStates`, `N-PhoneStates`, `N-WebDesktop`, `O-Paths`.
 *
 * Who lives where is `layoutHouse` in `@repo/hooks`, the phone's too, so the
 * two apps draw one house. It is drawn at the boards' size and scaled as one
 * piece to `width`.
 *
 * The house is decoration that tells a count: nothing waits on its motion,
 * and someone who asks for less motion sees it still, at its last frame.
 * Motion is the Web Animations API on opacity and transform only, timed from
 * the `house` tokens, so the browser runs it off the main thread.
 */
export function House({
  input,
  state,
  chapter,
  width,
  tintFor,
  faceless = false,
  flicker = false,
  className,
}: {
  /** The chapter's house (`houseInputFrom`), or none for an empty outline. */
  input?: HouseInput | null;
  state: HouseState;
  /** The chapter whose mark stands in the gable. */
  chapter?: {
    name: string | null;
    branding?: Record<string, unknown> | null;
    logoUrl?: string | null;
  } | null;
  /** The width to draw it at; its own size when left out. */
  width?: number;
  /** A member's initials tint, from `avatarTintFor(userId)`. */
  tintFor?: (userId: string) => { fill: string; text: string } | null;
  /** No faces at all: rooms only, for a screen the whole room sees (bid night). */
  faceless?: boolean;
  /** `newFaces`: the ringed rooms' lights come on with a flicker as they arrive. */
  flicker?: boolean;
  className?: string;
}) {
  const outline = houseIsOutline(state);
  const empty = houseIsEmpty(state);
  const layout = useMemo(
    // Before anyone is known the house is always the empty one.
    () => layoutHouse(input && !empty ? input : blueprintHouseInput(), house),
    [input, empty],
  );
  const reduced = usePrefersReducedMotion();
  const frame = useRef<HTMLDivElement>(null);
  useHouseMotion(frame, layout, state, reduced, flicker);

  const mine = layout.rooms.find((room) => room.kind === "mine") ?? null;
  const drawn = houseDrawnWidth(layout, state);
  const scale = width ? width / drawn : 1;
  const words = houseWords(layout.home, layout.total);
  const gold = state === "outline" || state === "lightsOn";
  return (
    <div
      role="img"
      aria-label={
        state === "lightsOn"
          ? words.lightsOn
          : outline
            ? words.outline
            : words.home
      }
      data-house-state={state}
      className={cn("fr:relative fr:shrink-0 fr:font-sans", className)}
      style={{ width: drawn * scale, height: layout.height * scale }}
    >
      <div
        ref={frame}
        aria-hidden="true"
        className="fr:absolute fr:top-0 fr:left-0 fr:origin-top-left"
        style={{ width: layout.width, height: layout.height, scale }}
      >
        <HouseFrame layout={layout} outline={outline} gold={gold} />
        {empty ? null : (
          <div
            data-house-part=""
            className="fr:absolute fr:grid fr:place-items-center"
            style={{
              left: layout.gable.x,
              top: layout.gable.y,
              width: layout.gable.width,
              height: layout.gable.height,
            }}
          >
            <ChapterMark
              name={chapter?.name ?? null}
              branding={chapter?.branding ?? null}
              logoUrl={chapter?.logoUrl ?? null}
              size="large"
            />
          </div>
        )}
        {layout.rooms.map((room) => (
          <Room
            key={room.key}
            room={room}
            state={state}
            reach={
              mine ? houseReach(room, mine, house.room + house.roomGap) : 0
            }
            waiting={room.resident?.waiting === true}
            faceless={faceless}
            tint={
              room.resident?.userId
                ? (tintFor?.(room.resident.userId) ?? null)
                : null
            }
          />
        ))}
        {empty
          ? null
          : layout.floors.map((floor) =>
              floor.label ? (
                <span
                  key={floor.key}
                  className={cn(
                    "fr:absolute fr:-translate-y-1/2 fr:truncate fr:text-caption fr:font-semibold",
                    floor.ground && state !== "greyed"
                      ? "fr:text-text-muted"
                      : "fr:text-text-off",
                  )}
                  style={{
                    left: layout.labelX,
                    top: floor.labelY,
                    maxWidth: house.labelWidth,
                  }}
                >
                  {floor.label}
                </span>
              ) : null,
            )}
      </div>
    </div>
  );
}

/** The roof, the chimney, the body and the door. */
function HouseFrame({
  layout,
  outline,
  gold,
}: {
  layout: HouseLayout;
  outline: boolean;
  gold: boolean;
}) {
  const { roof, body, door, chimney } = layout;
  const lineClass = gold
    ? "fr:stroke-house-gold"
    : outline
      ? "fr:stroke-house-blueprint"
      : "fr:stroke-house-roof-edge";
  const fillClass = outline ? "fr:fill-none" : "fr:fill-pane";
  const dash = outline ? `${house.dash} ${house.dash}` : undefined;
  return (
    <>
      <svg
        data-house-part=""
        width={layout.width}
        height={layout.height}
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="fr:absolute fr:top-0 fr:left-0 fr:overflow-visible"
      >
        <path
          d={`M${roof.left} ${roof.eave} L${roof.ridgeX} ${roof.top} L${roof.right} ${roof.eave}Z`}
          className={cn(fillClass, lineClass)}
          strokeDasharray={dash}
        />
        {outline ? null : (
          <path
            d={`M${chimney.map(([x, y]) => `${x} ${y}`).join(" L")}`}
            className={cn(fillClass, lineClass)}
          />
        )}
      </svg>
      <div
        data-house-part=""
        className={cn(
          "fr:absolute fr:border",
          outline
            ? cn(
                "fr:border-dashed",
                gold ? "fr:border-house-gold" : "fr:border-house-blueprint",
              )
            : cn(
                "fr:bg-pane",
                gold ? "fr:border-house-gold-line" : "fr:border-house-edge",
              ),
        )}
        style={{
          left: body.x,
          top: body.y,
          width: body.width,
          height: body.height,
          borderRadius: house.bodyRadius,
        }}
      />
      <div
        data-house-part=""
        className={cn(
          "fr:absolute fr:border fr:border-b-0",
          outline
            ? cn(
                "fr:border-dashed",
                gold ? "fr:border-house-gold" : "fr:border-house-blueprint",
              )
            : "fr:border-house-door-edge fr:bg-linear-to-b fr:from-house-door-top fr:to-house-door-bottom fr:shadow-door-glow",
        )}
        style={{
          left: door.x,
          top: door.y,
          width: door.width,
          height: door.height,
          borderTopLeftRadius: house.doorRadius,
          borderTopRightRadius: house.doorRadius,
        }}
      />
    </>
  );
}

/** How one room looks in a state: its fill, its edge, its glow. */
const roomClass = (
  room: HouseRoom,
  state: HouseState,
  waiting: boolean,
): string => {
  if (state === "outline")
    return "fr:border fr:border-dashed fr:border-house-gold";
  if (state === "blueprint")
    return "fr:border fr:border-dashed fr:border-house-blueprint";
  const greyed = state === "greyed";
  if (waiting) {
    return cn(
      "fr:border fr:border-dashed fr:bg-house-dark",
      greyed ? "fr:border-house-grey-edge" : "fr:border-house-blueprint",
    );
  }
  if (room.kind === "dark")
    return "fr:border fr:border-house-dark-edge fr:bg-house-dark";
  if (room.kind === "mine" && !room.resident) {
    return cn(
      "fr:border fr:border-dashed fr:bg-house-dark",
      greyed ? "fr:border-line-strong" : "fr:border-accent-primary",
    );
  }
  if (greyed) return "fr:border fr:border-house-grey-edge fr:bg-house-grey";
  return cn(
    "fr:border fr:bg-radial fr:from-house-lit-core fr:to-house-lit fr:shadow-room-glow",
    room.kind === "mine"
      ? "fr:border-accent-primary"
      : "fr:border-house-lit-edge",
    room.ringed && state === "newFaces" && "fr:ring-2 fr:ring-accent-primary",
  );
};

function Room({
  room,
  state,
  reach,
  tint,
  waiting,
  faceless,
}: {
  room: HouseRoom;
  state: HouseState;
  /** Rooms from yours, for the wave when you arrive. */
  reach: number;
  tint: { fill: string; text: string } | null;
  waiting: boolean;
  faceless: boolean;
}) {
  const shown =
    !houseIsEmpty(state) &&
    !waiting &&
    !faceless &&
    room.resident &&
    room.kind !== "dark";
  return (
    <div
      data-room={waiting ? "waiting" : room.kind}
      data-room-order={room.order}
      data-room-reach={reach}
      data-room-seat={room.kind === "mine" && !room.resident ? "" : undefined}
      data-room-ringed={room.ringed && state === "newFaces" ? "" : undefined}
      className={cn(
        "fr:absolute fr:grid fr:place-items-center",
        roomClass(room, state, waiting),
      )}
      style={{
        left: room.x,
        top: room.y,
        width: house.room,
        height: house.room,
        borderRadius: house.roomRadius,
      }}
    >
      {shown ? (
        <Face
          name={room.resident!.name}
          src={room.resident!.photo}
          tint={state === "greyed" ? null : tint}
          size="small"
          className={
            state === "greyed" ? "fr:opacity-away fr:grayscale" : undefined
          }
        />
      ) : null}
      {room.kind === "mine" && state === "arriving" ? (
        <span
          data-room-ring=""
          className="fr:pointer-events-none fr:absolute fr:inset-0 fr:rounded-full fr:border-2 fr:border-accent-primary fr:opacity-hidden"
        />
      ) : null}
    </div>
  );
}

const ease = (name: keyof typeof curve) =>
  `cubic-bezier(${curve[name].join(", ")})`;

/**
 * The house's motion, by state, on the frame's own elements. Each animation
 * fills backwards, so a room is dark before its light comes on, and every one
 * is cancelled when the state changes or the house leaves, which leaves the
 * still frame the markup already draws.
 */
function useHouseMotion(
  frame: React.RefObject<HTMLDivElement | null>,
  layout: HouseLayout,
  state: HouseState,
  reduced: boolean,
  flicker: boolean,
) {
  useEffect(() => {
    const root = frame.current;
    if (reduced || !root || typeof root.animate !== "function") return;
    const running: Animation[] = [];
    const play = (
      element: Element,
      keyframes: Keyframe[],
      options: KeyframeAnimationOptions,
    ) => {
      running.push(element.animate(keyframes, options));
    };
    const rooms = Array.from(
      root.querySelectorAll<HTMLElement>("[data-room-order]"),
    );
    const orderOf = (element: HTMLElement) =>
      Number(element.dataset.roomOrder ?? 0);

    if (state === "building") {
      // The house rises into place as it is built; `lightsOn` stands still.
      for (const part of root.querySelectorAll("[data-house-part]")) {
        play(
          part,
          [
            { opacity: 0, transform: "translateY(18px)" },
            { opacity: 1, transform: "none" },
          ],
          {
            duration: motion.signature.duration,
            easing: ease("settle"),
            fill: "backwards",
          },
        );
      }
    }

    if (state === "building" || state === "lightsOn") {
      for (const element of rooms) {
        if (element.dataset.room === "dark") continue;
        // The light comes on with a flicker, as a bulb does: up, nearly out, then on.
        play(
          element,
          [
            { opacity: 0, offset: 0 },
            { opacity: 0.6, offset: 0.35 },
            { opacity: 0.15, offset: 0.5 },
            { opacity: 1, offset: 1 },
          ],
          {
            duration: house.flicker,
            delay:
              motion.context.duration +
              houseRoomDelay({ order: orderOf(element) }, house.stagger),
            fill: "backwards",
          },
        );
      }
    }

    if (state === "arriving") {
      const mine = root.querySelector<HTMLElement>('[data-room="mine"]');
      const ring = mine?.querySelector("[data-room-ring]");
      if (ring) {
        play(
          ring,
          [
            { opacity: 0.9, transform: "scale(0.6)" },
            { opacity: 0, transform: `scale(${house.ringReach})` },
          ],
          {
            duration: house.ring,
            delay: motion.context.duration,
            easing: ease("out"),
          },
        );
      }
      if (mine) {
        play(
          mine,
          [
            { transform: "scale(0.4)", opacity: 0 },
            { transform: "none", opacity: 1 },
          ],
          {
            duration: motion.signature.duration,
            easing: ease("settle"),
            fill: "backwards",
          },
        );
        // One wave through the house, out from your room, timed from the
        // layout (`houseReach`), as the phone times it.
        for (const element of rooms) {
          if (element === mine || element.dataset.room !== "lit") continue;
          const steps = Number(element.dataset.roomReach ?? 0) || 0;
          play(element, [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], {
            duration: house.wave,
            delay: motion.signature.duration + steps * house.stagger * 2,
          });
        }
      }
    }

    if (state === "lit" || state === "building") {
      // An empty room kept for you breathes while it waits: once the house
      // has finished lighting, so it lights with the rest first.
      const seat = root.querySelector<HTMLElement>("[data-room-seat]");
      if (seat) {
        play(seat, [{ opacity: 1 }, { opacity: 0.55 }, { opacity: 1 }], {
          duration: house.breathe,
          delay:
            state === "building"
              ? motion.context.duration + houseBuildDuration(layout, house)
              : 0,
          iterations: Infinity,
          easing: "ease-in-out",
        });
      }
    }

    if (state === "newFaces") {
      for (const element of rooms) {
        if (element.dataset.roomRinged === undefined) continue;
        if (flicker) {
          // A new light comes on as a bulb does (bid night, #6561).
          play(
            element,
            [
              { opacity: 0, offset: 0 },
              { opacity: 0.6, offset: 0.35 },
              { opacity: 0.15, offset: 0.5 },
              { opacity: 1, offset: 1 },
            ],
            { duration: house.flicker, fill: "backwards" },
          );
        }
        play(
          element,
          [
            { transform: "scale(0.8)" },
            { transform: "scale(1.08)" },
            { transform: "none" },
          ],
          {
            duration: motion.signature.duration,
            delay: motion.context.duration,
            easing: ease("settle"),
          },
        );
      }
    }

    return () => {
      for (const animation of running) animation.cancel();
    };
  }, [frame, layout, state, reduced, flicker]);
}
