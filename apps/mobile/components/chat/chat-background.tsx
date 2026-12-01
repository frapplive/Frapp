import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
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
import { useChatBackground } from "@repo/hooks";
import { chapterInitials } from "@repo/validation";
import {
  CHAT_BACKGROUND_PAINTS,
  CHAT_BACKGROUND_PHOTO_BLUR_PX,
  CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
  type ChatBackgroundBuiltInKey,
  type ChatBackgroundLayer,
} from "@repo/theme/chat-backgrounds";
import { useFrappTheme } from "@/lib/theme";
import { useChapterBranding } from "@/lib/chapter-branding";

/**
 * What sits behind a channel's messages (#3973): its own background, else the
 * chapter default, else plain. The same paints the web draws
 * (`@repo/theme/chat-backgrounds`), as SVG; every built-in and the photo scrim
 * are measured AA against the thread's text tokens in the web's
 * `chat-background-contrast.spec.ts` (the tokens are shared).
 *
 * Fills its parent behind the list and takes no touches. Until the read
 * resolves, and on any failure, it draws nothing, so the screen's own
 * `--background` shows: plain.
 */
export function ChatBackground({ channelId }: { channelId: string | null }) {
  const { data } = useChatBackground(channelId);
  const { tokens } = useFrappTheme();
  // The same text mark the rest of the app shows, which hides the letters
  // of an organization that never displays them (#3421), as web does.
  const letters = useChapterLetters();

  // An unknown key (a newer API than this build) draws plain, never throws.
  // `paint`: Holiday drawn as Hanukkah on its dates (#6521).
  const stored = data?.paint ?? "plain";
  const key =
    stored === "photo" || stored in CHAT_BACKGROUND_PAINTS ? stored : "plain";
  if (key === "plain") return null;
  if (key === "photo") {
    if (!data?.photo_url) return null;
    return (
      <View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        testID="chat-background-photo"
      >
        <Image
          source={{ uri: data.photo_url }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          blurRadius={CHAT_BACKGROUND_PHOTO_BLUR_PX}
        />
        <View
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: tokens.color.surface.background,
              opacity: CHAT_BACKGROUND_PHOTO_SCRIM_ALPHA,
            },
          ]}
        />
      </View>
    );
  }
  return <ChatBackgroundPaint paintKey={key} letters={letters} snowFalls />;
}

type SnowLayer = Extract<ChatBackgroundLayer, { kind: "snow" }>;

/**
 * Holiday's snow in a thread (#6149), drifting down one tile every
 * `fallSeconds`. One SVG drawn once, moved by a Reanimated transform on the
 * UI thread, so the falling costs no JS work and no re-render; Reduce Motion
 * holds it still.
 */
function Snowfall({ layer, id }: { layer: SnowLayer; id: string }) {
  const reduceMotion = useReducedMotion();
  const fall = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      fall.set(0);
      return;
    }
    fall.set(
      withRepeat(
        withTiming(1, {
          duration: layer.fallSeconds * 1000,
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
      style={[
        {
          position: "absolute",
          left: 0,
          right: 0,
          bottom: 0,
          top: -layer.tile,
        },
        fallStyle,
      ]}
    >
      <Svg width="100%" height="100%">
        <SnowFill layer={layer} id={id} />
      </Svg>
    </Animated.View>
  );
}

function SnowFill({ layer, id }: { layer: SnowLayer; id: string }) {
  return (
    <Fill id={id}>
      <Pattern
        id={id}
        patternUnits="userSpaceOnUse"
        width={layer.tile}
        height={layer.tile}
      >
        {layer.flakes.map((f) => (
          <Circle
            key={`${f.x}-${f.y}`}
            cx={f.x}
            cy={f.y}
            r={f.r}
            fill={layer.color}
            fillOpacity={layer.alpha}
          />
        ))}
      </Pattern>
    </Fill>
  );
}

/**
 * The chapter's letters for the Letters background: its text mark, else its
 * initials, as web's `chapterMarkFor` falls back.
 */
export function useChapterLetters(): string {
  const branding = useChapterBranding();
  return (
    branding.textMark ??
    (branding.chapterName ? chapterInitials(branding.chapterName) : "")
  );
}

/**
 * One built-in background, filling its parent: the thread draws it full
 * screen, and the picker's swatches (`chat-background-picker.tsx`) draw the
 * same component small, so what is picked is what members see.
 *
 * `idPrefix` keeps the SVG definition ids apart when several are on screen.
 * `snowFalls` lets Holiday's snow drift (the thread); a swatch holds it still.
 */
export function ChatBackgroundPaint({
  paintKey,
  letters,
  idPrefix = "bg",
  testID,
  snowFalls = false,
}: {
  paintKey: ChatBackgroundBuiltInKey;
  letters: string;
  idPrefix?: string;
  testID?: string;
  snowFalls?: boolean;
}) {
  // A key this build doesn't know (a newer API) draws plain, never throws,
  // whichever caller handed it in.
  const paint =
    CHAT_BACKGROUND_PAINTS[paintKey] ?? CHAT_BACKGROUND_PAINTS.plain;
  const snowIndex = paint.layers.findIndex((layer) => layer.kind === "snow");
  const snow =
    snowFalls && snowIndex >= 0
      ? (paint.layers[snowIndex] as SnowLayer)
      : undefined;
  return (
    <View
      pointerEvents="none"
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: paint.base, overflow: "hidden" },
      ]}
      testID={testID ?? `chat-background-${paintKey}`}
    >
      <Svg width="100%" height="100%">
        {paint.layers.map((layer, i) => {
          const id = `${idPrefix}-${paintKey}-${i}`;
          switch (layer.kind) {
            case "linear": {
              // CSS angles: 0deg points up, clockwise.
              const rad = (layer.angle * Math.PI) / 180;
              const dx = Math.sin(rad) / 2;
              const dy = -Math.cos(rad) / 2;
              return (
                <Fill key={id} id={id}>
                  <LinearGradient
                    id={id}
                    x1={0.5 - dx}
                    y1={0.5 - dy}
                    x2={0.5 + dx}
                    y2={0.5 + dy}
                  >
                    {layer.stops.map((s) => (
                      <Stop
                        key={s.offset}
                        offset={s.offset}
                        stopColor={s.color}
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
                    width={1}
                    height={layer.height * 2}
                  >
                    <Rect
                      width={1}
                      height={layer.height}
                      fill={layer.colors[1]}
                    />
                    <Rect
                      y={layer.height}
                      width={1}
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
                    width={1}
                    height={layer.every}
                  >
                    <Rect
                      width={1}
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
                    <SvgText
                      x={10}
                      y={40}
                      fontFamily="Georgia"
                      fontSize={layer.fontSize}
                      fill={layer.color}
                      fillOpacity={layer.alphas[0]}
                      letterSpacing={2}
                    >
                      {letters}
                    </SvgText>
                    <SvgText
                      x={85}
                      y={88}
                      fontFamily="Georgia"
                      fontSize={layer.fontSize}
                      fill={layer.color}
                      fillOpacity={layer.alphas[1]}
                      letterSpacing={2}
                    >
                      {letters}
                    </SvgText>
                  </Pattern>
                </Fill>
              );
            case "snow":
              // Drawn by `Snowfall` above the still layers when it falls.
              if (snow) return null;
              return <SnowFill key={id} layer={layer} id={id} />;
          }
        })}
      </Svg>
      {snow ? (
        <Snowfall layer={snow} id={`${idPrefix}-${paintKey}-${snowIndex}`} />
      ) : null}
    </View>
  );
}

/** One full-bleed rect painted with the definition it wraps. */
function Fill({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <>
      <Defs>{children}</Defs>
      <Rect width="100%" height="100%" fill={`url(#${id})`} />
    </>
  );
}
