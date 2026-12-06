import { type ReactNode, useEffect, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from "react-native-reanimated";
import { Image } from "expo-image";
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import {
  CHAT_BACKGROUND_LETTERS_FACE,
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
  chatBackgroundPaints,
  type ChatBackgroundBuiltInKey,
  type ChatBackgroundLayer,
} from "@repo/chat-core/chat-backgrounds";
import { useChatBackground, useCurrentChapter } from "@repo/hooks";
import { orgHidingGreekLettersIn } from "@repo/org-archetypes";
import { chapterInitials, chapterTextMark } from "@repo/validation";
import { color } from "../theme";
import { useUi } from "../ui/provider";

/**
 * The built-in paints in the new look: the shared ones, with Plain as this
 * look's own ground.
 */
const PAINTS = chatBackgroundPaints(color.ground);

/**
 * Bands and rules repeat down the conversation only, so their tile is a
 * strip one unit wide: the pattern stretches it across.
 */
const STRIP = 1;

type PickedKey = Exclude<ChatBackgroundBuiltInKey, "plain">;

/** What a conversation draws behind its messages, when it is not plain. */
export type ConversationBackground =
  { kind: "paint"; key: PickedKey } | { kind: "photo"; url: string };

/**
 * What sits behind a conversation's messages (#3973, kept in the new look
 * by Paul's pick of 2026-12-03 on #6450): the channel's own background, else
 * the chapter default, else plain; Holiday in season, and Hanukkah's blue on
 * its dates. `useChatBackground` (`@repo/hooks`) resolves all of that, the
 * read today's chat makes. `null` is plain: nothing to draw, so the screen's
 * own ground shows. That is also the answer until the read resolves, on any
 * failure, for a key this build doesn't know (a newer API), and for a photo
 * with no address.
 */
export function useConversationBackground(
  channelId: string | null,
): ConversationBackground | null {
  const { data } = useChatBackground(channelId);
  const stored = data?.paint ?? "plain";
  const url = data?.photo_url ?? null;
  return useMemo(() => {
    if (stored === "photo") return url ? { kind: "photo", url } : null;
    if (stored === "plain" || !Object.hasOwn(PAINTS, stored)) return null;
    return { kind: "paint", key: stored as PickedKey };
  }, [stored, url]);
}

/**
 * A conversation's background on the phone (#6851), filling its parent
 * behind the messages and taking no touches. The paints are the ones every
 * renderer draws (`@repo/chat-core/chat-backgrounds`), as SVG; a photo sits
 * blurred under a scrim of this look's ground. Every text colour the
 * conversation draws over it is measured in
 * `chat-background-contrast.spec.ts`.
 */
export function ChatBackground({
  background,
}: {
  background: ConversationBackground | null;
}) {
  if (!background) return null;
  if (background.kind === "photo") {
    return (
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        testID="chat-background-photo"
      >
        <Image
          source={{ uri: background.url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={CHAT_BACKGROUND_PHOTO_BLUR_PX}
        />
        <View
          testID="chat-background-scrim"
          style={[StyleSheet.absoluteFill, styles.scrim]}
        />
      </View>
    );
  }
  return <Paint paintKey={background.key} />;
}

type SnowLayer = Extract<ChatBackgroundLayer, { kind: "snow" }>;

function Paint({ paintKey }: { paintKey: PickedKey }) {
  const paint = PAINTS[paintKey];
  const letters = useChapterLetters();
  const snowIndex = paint.layers.findIndex((layer) => layer.kind === "snow");
  const snow = paint.layers[snowIndex] as SnowLayer | undefined;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        styles.clipped,
        { backgroundColor: paint.base },
      ]}
      testID={`chat-background-${paintKey}`}
    >
      <Svg width="100%" height="100%">
        {paint.layers.map((layer, index) => {
          const id = `chat-background-${paintKey}-${index}`;
          switch (layer.kind) {
            case "linear": {
              // CSS angles: 0deg points up, clockwise.
              const turn = (layer.angle * Math.PI) / 180;
              const dx = Math.sin(turn) / 2;
              const dy = -Math.cos(turn) / 2;
              return (
                <Fill key={id} id={id}>
                  <LinearGradient
                    id={id}
                    x1={0.5 - dx}
                    y1={0.5 - dy}
                    x2={0.5 + dx}
                    y2={0.5 + dy}
                  >
                    {layer.stops.map((stop) => (
                      <Stop
                        key={stop.offset}
                        offset={stop.offset}
                        stopColor={stop.color}
                      />
                    ))}
                  </LinearGradient>
                </Fill>
              );
            }
            case "radial":
              return (
                <Fill key={id} id={id}>
                  <RadialGradient
                    id={id}
                    cx={layer.cx}
                    cy={layer.cy}
                    rx={layer.rx}
                    ry={layer.ry}
                    fx={layer.cx}
                    fy={layer.cy}
                  >
                    <Stop
                      offset={0}
                      stopColor={layer.color}
                      stopOpacity={layer.alpha}
                    />
                    <Stop
                      offset={layer.fade}
                      stopColor={layer.color}
                      stopOpacity={0}
                    />
                  </RadialGradient>
                </Fill>
              );
            case "bands":
              return (
                <Fill key={id} id={id}>
                  <Pattern
                    id={id}
                    patternUnits="userSpaceOnUse"
                    width={STRIP}
                    height={layer.height * 2}
                  >
                    <Rect
                      width={STRIP}
                      height={layer.height}
                      fill={layer.colors[1]}
                    />
                    <Rect
                      y={layer.height}
                      width={STRIP}
                      height={layer.height}
                      fill={layer.colors[0]}
                    />
                  </Pattern>
                </Fill>
              );
            case "rules":
              return (
                <Fill key={id} id={id}>
                  <Pattern
                    id={id}
                    patternUnits="userSpaceOnUse"
                    width={STRIP}
                    height={layer.every}
                  >
                    <Rect
                      width={STRIP}
                      height={layer.thickness}
                      fill={layer.color}
                      fillOpacity={layer.alpha}
                    />
                  </Pattern>
                </Fill>
              );
            case "letters":
              if (!letters) return null;
              return (
                <Fill key={id} id={id}>
                  <Pattern
                    id={id}
                    patternUnits="userSpaceOnUse"
                    width={layer.width}
                    height={layer.height}
                  >
                    {layer.marks.map((mark, at) => (
                      <SvgText
                        key={at}
                        x={mark.x}
                        y={mark.y}
                        fontFamily={CHAT_BACKGROUND_LETTERS_FACE}
                        fontSize={layer.fontSize}
                        fill={layer.color}
                        fillOpacity={layer.alphas[at]}
                        letterSpacing={layer.tracking}
                      >
                        {letters}
                      </SvgText>
                    ))}
                  </Pattern>
                </Fill>
              );
            case "snow":
              // Drawn by `Snowfall`, over the still layers.
              return null;
          }
        })}
      </Svg>
      {snow ? (
        <Snowfall
          layer={snow}
          id={`chat-background-${paintKey}-${snowIndex}`}
        />
      ) : null}
    </View>
  );
}

/**
 * The season's snow, drifting down one tile every `fallSeconds`: the pace is
 * the paint's own, the same on every renderer, slow enough to sit behind
 * the reading. One SVG drawn once and moved by a transform on the UI thread,
 * so the falling costs no JS work and no re-render. It holds still for
 * someone who asked their phone for less motion.
 */
function Snowfall({ layer, id }: { layer: SnowLayer; id: string }) {
  const { reduceMotion } = useUi();
  const fall = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      fall.set(0);
      return;
    }
    fall.set(
      withRepeat(
        withTiming(1, {
          duration: layer.fallSeconds * MS_IN_SECOND,
          easing: Easing.linear,
        }),
        -1,
        false,
      ),
    );
  }, [fall, reduceMotion, layer.fallSeconds]);
  const fallStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: fall.get() * layer.tile }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      testID="chat-background-snowfall"
      // One tile taller than the conversation, so the tile that drifts in
      // at the top is already drawn.
      style={[styles.snow, { top: -layer.tile }, fallStyle]}
    >
      <Svg width="100%" height="100%">
        <Fill id={id}>
          <Pattern
            id={id}
            patternUnits="userSpaceOnUse"
            width={layer.tile}
            height={layer.tile}
          >
            {layer.flakes.map((flake) => (
              <Circle
                key={`${flake.x}-${flake.y}`}
                cx={flake.x}
                cy={flake.y}
                r={flake.r}
                fill={layer.color}
                fillOpacity={layer.alpha}
              />
            ))}
          </Pattern>
        </Fill>
      </Svg>
    </Animated.View>
  );
}

const MS_IN_SECOND = 1000;

/**
 * The chapter's letters for the Letters background: its text mark (its short
 * name, else its Greek letters unless it turned them off), else its
 * initials. An organization that never displays its letters keeps them out
 * whatever its stored switch says (#3421), as everywhere the mark is drawn.
 */
function useChapterLetters(): string {
  const { data } = useCurrentChapter();
  const name = data?.name;
  const branding = data?.branding as Record<string, unknown> | undefined;
  return useMemo(() => {
    const mark = chapterTextMark(
      orgHidingGreekLettersIn(name)
        ? { ...branding, show_greek_letters: false }
        : branding,
    )?.text;
    return mark ?? (name ? chapterInitials(name) : "");
  }, [name, branding]);
}

/** One full-bleed rect painted with the definition it wraps. */
function Fill({ id, children }: { id: string; children: ReactNode }) {
  return (
    <>
      <Defs>{children}</Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  );
}

const styles = StyleSheet.create({
  clipped: { overflow: "hidden" },
  scrim: {
    backgroundColor: color.ground,
    opacity: CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
  },
  snow: { position: "absolute", left: 0, right: 0, bottom: 0 },
});
