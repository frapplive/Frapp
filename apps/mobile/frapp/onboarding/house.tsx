import { useEffect, useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import Svg, { Path } from "react-native-svg";
import {
  blueprintHouseInput,
  houseBuildDuration,
  houseFarthestReach,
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
import { ChapterMark } from "../shell/chapter-mark";
import { color, elevation, house, motion, opacity, text } from "../theme";
import { Face } from "../ui/face";
import { useAccent, useUi } from "../ui/provider";

/**
 * The house of rooms on the phone (Cutover 4.1, #6559): web's
 * `apps/web/frapp/onboarding/house.tsx`, drawn from the same layout
 * (`layoutHouse` in `@repo/hooks`), so the two apps show one house. One floor
 * per class, oldest at the top; a lit room per member who is home, a dark one
 * per invite still waiting; the chapter's mark in the gable; your room by the
 * door in the chapter's colour.
 *
 * Motion runs on the UI thread from one shared clock: each room reads the
 * clock and its own place in the order, so 47 rooms lighting cost one timing
 * animation, not 47 timers on the JS thread. Reduce Motion shows the still
 * house, and nothing waits on the motion.
 */
export function House({
  input,
  state,
  chapter,
  width,
  height,
  tintFor,
}: {
  input?: HouseInput | null;
  state: HouseState;
  chapter?: {
    name: string | null;
    branding?: Record<string, unknown> | null;
    logoUrl?: string | null;
  } | null;
  /** The width to draw it at; its own size when left out. */
  width?: number;
  /**
   * The most height it may take: drawn smaller than `width` asks when the
   * space left on a screen is short, so the screen never has to scroll.
   */
  height?: number;
  tintFor?: (userId: string) => { fill: string; text: string } | null;
}) {
  const outline = houseIsOutline(state);
  const empty = houseIsEmpty(state);
  const layout = useMemo(
    // Before anyone is known the house is always the empty one.
    () => layoutHouse(input && !empty ? input : blueprintHouseInput(), house),
    [input, empty],
  );
  // Reanimated's answer is there on the first frame; the provider's arrives
  // a moment later. Either one asks for the still house.
  const systemReduce = useReducedMotion();
  const reduceMotion = useUi().reduceMotion || systemReduce;
  const accent = useAccent();
  const drawn = houseDrawnWidth(layout, state);
  const scale = Math.min(
    width ? width / drawn : 1,
    height ? height / layout.height : Infinity,
  );
  const words = houseWords(layout.home, layout.total);

  const span = runLength(layout, state);
  // The clock, in ms: at `span` the house is at rest.
  const clock = useSharedValue(reduceMotion ? span : 0);
  useEffect(() => {
    cancelAnimation(clock);
    if (reduceMotion || span === 0) {
      clock.value = span;
      return;
    }
    clock.value = 0;
    clock.value = withTiming(span, { duration: span, easing: Easing.linear });
    return () => cancelAnimation(clock);
  }, [clock, span, state, reduceMotion, layout]);

  // An empty room kept for you breathes while it waits: in the lit house,
  // and once a house being built has finished lighting.
  const hasSeat = layout.rooms.some(
    (room) => room.kind === "mine" && !room.resident,
  );
  const breathes =
    hasSeat && !reduceMotion && (state === "lit" || state === "building");
  const breath = useSharedValue(1);
  useEffect(() => {
    cancelAnimation(breath);
    breath.value = 1;
    if (!breathes) return;
    breath.value = withDelay(
      state === "building" ? span : 0,
      withRepeat(
        withTiming(opacity.away, {
          duration: house.breathe / 2,
          easing: Easing.inOut(Easing.ease),
        }),
        -1,
        true,
      ),
    );
    return () => cancelAnimation(breath);
  }, [breath, breathes, span, state]);

  const mine = layout.rooms.find((room) => room.kind === "mine") ?? null;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={
        state === "lightsOn"
          ? words.lightsOn
          : outline
            ? words.outline
            : words.home
      }
      testID={`house-${state}`}
      style={{ width: drawn * scale, height: layout.height * scale }}
    >
      <View
        style={[
          styles.frame,
          {
            width: layout.width,
            height: layout.height,
            transform: [
              { translateX: (layout.width * (scale - 1)) / 2 },
              { translateY: (layout.height * (scale - 1)) / 2 },
              { scale },
            ],
          },
        ]}
      >
        <HouseFrame
          layout={layout}
          outline={outline}
          gold={state === "outline" || state === "lightsOn"}
          clock={clock}
          state={state}
        >
          {empty ? null : (
            <View
              style={[
                styles.gable,
                {
                  left: layout.gable.x,
                  top: layout.gable.y,
                  width: layout.gable.width,
                  height: layout.gable.height,
                },
              ]}
            >
              <ChapterMark
                name={chapter?.name ?? null}
                branding={chapter?.branding ?? null}
                logoUrl={chapter?.logoUrl ?? null}
                size="house"
              />
            </View>
          )}
        </HouseFrame>
        {layout.rooms.map((room) => (
          <Room
            key={room.key}
            room={room}
            state={state}
            clock={clock}
            breath={breath}
            mine={mine}
            accentEdge={accent.primary}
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
                <Text
                  key={floor.key}
                  numberOfLines={1}
                  style={[
                    styles.label,
                    floor.ground && state !== "greyed" && styles.labelGround,
                    {
                      left: layout.labelX,
                      top: floor.labelY - CAPTION_MIDDLE,
                      maxWidth: house.labelWidth,
                    },
                  ]}
                >
                  {floor.label}
                </Text>
              ) : null,
            )}
      </View>
    </View>
  );
}

/** How long a state's motion runs, in ms; 0 for a state that holds still. */
function runLength(layout: HouseLayout, state: HouseState): number {
  if (state === "building" || state === "lightsOn") {
    return motion.context.duration + houseBuildDuration(layout, house);
  }
  if (state === "arriving") {
    // Until the ring has gone and the wave has reached the farthest room.
    const wave =
      houseFarthestReach(layout, house.room + house.roomGap) *
        house.stagger *
        2 +
      house.wave;
    return motion.signature.duration + Math.max(house.ring, wave);
  }
  if (state === "newFaces")
    return motion.context.duration + motion.signature.duration;
  return 0;
}

/** The roof, the chimney, the body and the door. */
function HouseFrame({
  layout,
  outline,
  gold,
  clock,
  state,
  children,
}: {
  layout: HouseLayout;
  outline: boolean;
  gold: boolean;
  clock: SharedValue<number>;
  state: HouseState;
  /** The gable's mark, which rises with the house. */
  children?: React.ReactNode;
}) {
  const { roof, body, door, chimney } = layout;
  const line = gold
    ? color.houseGold
    : outline
      ? color.houseBlueprint
      : color.houseRoofEdge;
  const dash = outline ? [house.dash, house.dash] : undefined;
  const building = state === "building";
  // The house rises into place as it is built.
  const rise = useAnimatedStyle(() => {
    if (!building) return { opacity: 1, transform: [{ translateY: 0 }] };
    const done = Math.min(1, clock.value / motion.context.duration);
    return {
      opacity: done,
      transform: [{ translateY: (1 - done) * house.roomGap * 3 }],
    };
  });
  return (
    <Animated.View style={[StyleSheet.absoluteFill, rise]}>
      <Svg
        width={layout.width}
        height={layout.height}
        style={StyleSheet.absoluteFill}
      >
        <Path
          d={`M${roof.left} ${roof.eave} L${roof.ridgeX} ${roof.top} L${roof.right} ${roof.eave}Z`}
          fill={outline ? "none" : color.pane}
          strokeLinejoin="round"
          stroke={line}
          strokeDasharray={dash}
        />
        {outline ? null : (
          <Path
            d={`M${chimney.map(([x, y]) => `${x} ${y}`).join(" L")}`}
            fill={color.pane}
            stroke={line}
          />
        )}
      </Svg>
      <View
        style={[
          styles.body,
          outline
            ? [styles.dashed, { borderColor: line }]
            : [styles.bodySolid, gold && styles.bodyGold],
          { left: body.x, top: body.y, width: body.width, height: body.height },
        ]}
      />
      <View
        style={[
          styles.door,
          outline ? [styles.dashed, { borderColor: line }] : styles.doorSolid,
          { left: door.x, top: door.y, width: door.width, height: door.height },
        ]}
      />
      {children}
    </Animated.View>
  );
}

function Room({
  room,
  state,
  clock,
  breath,
  mine,
  accentEdge,
  tint,
}: {
  room: HouseRoom;
  state: HouseState;
  clock: SharedValue<number>;
  breath: SharedValue<number>;
  mine: HouseRoom | null;
  accentEdge: string;
  tint: { fill: string; text: string } | null;
}) {
  const outline = houseIsOutline(state);
  const greyed = state === "greyed";
  const seat = room.kind === "mine" && !room.resident;
  // A room kept for someone who hasn't answered yet (a bid still out,
  // #6561): dashed and empty, as web draws it.
  const waiting = room.resident?.waiting === true;
  const ringed = room.ringed && state === "newFaces";
  const lights =
    (state === "building" || state === "lightsOn") && room.kind !== "dark";
  const arriving = state === "arriving";
  const isMine = room.kind === "mine";
  const delay = motion.context.duration + houseRoomDelay(room, house.stagger);
  // Rooms from your room, for the one wave that runs out from it.
  const reach =
    mine && room.kind === "lit"
      ? houseReach(room, mine, house.room + house.roomGap)
      : 0;
  const waveAt = motion.signature.duration + reach * house.stagger * 2;

  const animated = useAnimatedStyle(() => {
    const t = clock.value;
    if (lights) {
      // A bulb's flicker: up, nearly out, then on.
      const p = (t - delay) / house.flicker;
      const lit = p <= 0 ? 0 : p < 0.35 ? 0.6 : p < 0.5 ? 0.15 : 1;
      // A kept seat, once lit, breathes with the rest of the wait.
      return {
        opacity: seat && p >= 1 ? breath.value : lit,
        transform: [{ scale: 1 }],
      };
    }
    if (arriving && isMine) {
      const p = Math.min(1, t / motion.signature.duration);
      const settle = 1 - Math.pow(1 - p, 3);
      return { opacity: p, transform: [{ scale: 0.4 + 0.6 * settle }] };
    }
    if (arriving && reach > 0) {
      const p = (t - waveAt) / house.wave;
      const dip =
        p <= 0 || p >= 1 ? 1 : 1 - (1 - opacity.away) * Math.sin(Math.PI * p);
      return { opacity: dip, transform: [{ scale: 1 }] };
    }
    if (ringed) {
      const p = Math.max(
        0,
        Math.min(1, (t - motion.context.duration) / motion.signature.duration),
      );
      const pop =
        p < 0.6 ? 0.8 + (0.28 * p) / 0.6 : 1.08 - (0.08 * (p - 0.6)) / 0.4;
      return {
        opacity: 1,
        transform: [{ scale: p === 0 || p === 1 ? 1 : pop }],
      };
    }
    if (seat && !greyed && !outline)
      return { opacity: breath.value, transform: [{ scale: 1 }] };
    return { opacity: 1, transform: [{ scale: 1 }] };
  });

  const ring = useAnimatedStyle(() => {
    if (!(arriving && isMine)) return { opacity: 0 };
    const p = (clock.value - motion.context.duration) / house.ring;
    if (p <= 0 || p >= 1) return { opacity: 0 };
    const out = 1 - Math.pow(1 - p, 3);
    return {
      opacity: 0.9 * (1 - p),
      transform: [{ scale: 0.6 + (house.ringReach - 0.6) * out }],
    };
  });

  const look = outline
    ? [
        styles.dashed,
        {
          borderColor:
            state === "outline" ? color.houseGold : color.houseBlueprint,
        },
      ]
    : room.kind === "dark"
      ? styles.dark
      : waiting
        ? [
            styles.dashed,
            styles.darkFill,
            { borderColor: greyed ? color.lineStrong : color.houseBlueprint },
          ]
        : seat
          ? [
              styles.dashed,
              styles.darkFill,
              { borderColor: greyed ? color.lineStrong : accentEdge },
            ]
          : greyed
            ? styles.grey
            : [
                styles.lit,
                isMine && { borderColor: accentEdge },
                ringed && [styles.ringed, { borderColor: accentEdge }],
              ];
  const shown =
    !houseIsEmpty(state) &&
    !waiting &&
    room.resident &&
    room.kind !== "dark";
  return (
    <Animated.View
      testID={waiting ? "room-waiting" : `room-${room.kind}`}
      style={[styles.room, look, { left: room.x, top: room.y }, animated]}
    >
      {shown ? (
        <Face
          name={room.resident!.name}
          src={room.resident!.photo}
          tint={greyed ? null : tint}
          size="small"
          away={greyed ? "Away" : null}
        />
      ) : null}
      {arriving && isMine ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.ring, { borderColor: accentEdge }, ring]}
        />
      ) : null}
    </Animated.View>
  );
}

/** Half a floor name's line, to centre it on its floor. */
const CAPTION_MIDDLE = (text("caption").lineHeight ?? 0) / 2;

const styles = StyleSheet.create({
  frame: { position: "absolute", top: 0, left: 0 },
  gable: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    position: "absolute",
    borderWidth: 1,
    borderRadius: house.bodyRadius,
  },
  bodySolid: { backgroundColor: color.pane, borderColor: color.houseEdge },
  door: {
    position: "absolute",
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: house.doorRadius,
    borderTopRightRadius: house.doorRadius,
  },
  doorSolid: {
    backgroundColor: color.houseDoorTop,
    borderColor: color.houseDoorEdge,
    ...elevation("doorGlow"),
  },
  dashed: { borderStyle: "dashed", borderWidth: 1 },
  bodyGold: { borderColor: color.houseGoldLine },
  room: {
    position: "absolute",
    width: house.room,
    height: house.room,
    borderRadius: house.roomRadius,
    alignItems: "center",
    justifyContent: "center",
  },
  lit: {
    borderWidth: 1,
    backgroundColor: color.houseLit,
    borderColor: color.houseLitEdge,
    ...elevation("roomGlow"),
  },
  ringed: { borderWidth: 2 },
  dark: {
    borderWidth: 1,
    backgroundColor: color.houseDark,
    borderColor: color.houseDarkEdge,
  },
  darkFill: { backgroundColor: color.houseDark },
  grey: {
    borderWidth: 1,
    backgroundColor: color.houseGrey,
    borderColor: color.houseGreyEdge,
  },
  ring: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: house.room,
    borderWidth: 2,
  },
  label: { position: "absolute", ...text("caption"), color: color.textOff },
  labelGround: { color: color.textMuted },
});
