import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { hsvToHex, type Hsv } from "@repo/color";
import { useChapterRoleColors } from "@repo/hooks";
import { ROLES_PAGE_WORDS } from "@repo/hooks/roles-page";
import { useRoleColorPicker } from "@repo/hooks/use-role-view";
import {
  ROLE_COLOR_HUE_STOPS,
  ROLE_COLOR_PICKER_COPY,
  roleColorLabel,
} from "@repo/validation";
import { color, radius, scrollbar, size, space, text } from "@repo/theme/phone";
import { Field, TextField } from "@repo/ui/phone/field";
import { PickerPill } from "../ui/picker";
import { Group, Row } from "../ui/row";
import { Sheet } from "../ui/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { ColorDot } from "./roles-parts";

/**
 * A role's color, picked on its own card, as web's: No color and Custom, the thirty swatches, the chapter's
 * own. A swatch applies on the tap and closes the sheet; Custom applies
 * once, when the sheet closes, however many drags it took
 * (`useRoleColorPicker`).
 */
export function RoleColorPicker({
  value,
  disabled,
  onPick,
}: {
  value: string | null;
  disabled: boolean;
  onPick: (next: string | null) => void;
}) {
  const picker = useRoleColorPicker(value, onPick, useChapterRoleColors());
  const { open, setOpen, swatches, pick, same, shown, custom } = picker;
  return (
    <>
      <PickerPill
        size="small"
        label={ROLES_PAGE_WORDS.color}
        shown={roleColorLabel(value)}
        held={open}
        disabled={disabled}
        onPress={() => setOpen(true)}
      />
      <Sheet
        scrolls={false}
        open={open}
        onClose={() => setOpen(false)}
        title={ROLES_PAGE_WORDS.color}
      >
        <ScrollView
          indicatorStyle={scrollbar.indicatorOnPhone}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.colors}
        >
          <Group>
            <Row
              size="compact"
              lead={
                <Symbol
                  name="unavailable"
                  size="small"
                  tint={color.textMuted}
                />
              }
              title={ROLE_COLOR_PICKER_COPY.none}
              current={shown === null}
              onOpen={() => pick(null)}
            />
            <Row
              size="compact"
              lead={
                picker.customPressed ? (
                  <ColorDot hex={shown} />
                ) : (
                  <Symbol
                    name="customTint"
                    size="small"
                    tint={color.textMuted}
                  />
                )
              }
              title={ROLE_COLOR_PICKER_COPY.custom}
              current={picker.customPressed}
              trailing={
                <Symbol
                  name={custom.open ? "expand" : "open"}
                  size="small"
                  tint={color.textFaint}
                />
              }
              onOpen={custom.toggle}
            />
          </Group>
          {custom.open ? <CustomColor custom={custom} /> : null}
          <View style={styles.grid} accessibilityRole="radiogroup">
            {swatches.map((swatch) => (
              <Pressable
                key={swatch.hex}
                accessibilityRole="radio"
                accessibilityLabel={swatch.label}
                accessibilityState={{ checked: same(swatch.hex) }}
                onPress={() => pick(swatch.hex)}
                style={[
                  styles.swatch,
                  { backgroundColor: swatch.hex },
                  same(swatch.hex) && styles.swatchHeld,
                ]}
              />
            ))}
          </View>
        </ScrollView>
      </Sheet>
    </>
  );
}

type CustomState = ReturnType<typeof useRoleColorPicker>["custom"];

/**
 * A square's or a bar's thumb, in the colour it sits on, centred on its
 * point: a box of no size at the point, holding the thumb in its middle.
 */
function Thumb({
  hex,
  at,
}: {
  hex: string;
  /** The point; a bar's thumb spans its height (`top` and `bottom` 0). */
  at: { left: number; top: number; bottom?: number; height?: number };
}) {
  return (
    <View pointerEvents="none" style={[styles.thumbAt, at]}>
      <View style={[styles.thumb, { backgroundColor: hex }]} />
    </View>
  );
}

/** The square's two ends: no saturation at full brightness, and no brightness. */
const SQUARE_LIGHT = hsvToHex({ h: 0, s: 0, v: 1 });
const SQUARE_DARK = hsvToHex({ h: 0, s: 0, v: 0 });
/** The square's shape, as web's (`fr:aspect-3/2`). */
const SQUARE_ASPECT = 3 / 2;

const clamp = (n: number) => Math.max(0, Math.min(1, n));

/**
 * Custom on the phone, as web's: the square and the bar follow a finger,
 * and the hex field takes its text on Done or on leaving it. The line under
 * the field says when the colour was made lighter or moved off red or gold.
 */
function CustomColor({ custom }: { custom: CustomState }) {
  const { hsv, move } = custom;
  const [width, setWidth] = useState(0);
  const height = width / SQUARE_ASPECT;
  const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
  const percent = (n: number) => Math.round(n * 100);
  const onLayout = (event: LayoutChangeEvent) =>
    setWidth(event.nativeEvent.layout.width);
  const squareAt = (x: number, y: number): Hsv => ({
    ...hsv,
    s: clamp(x / Math.max(width, 1)),
    v: 1 - clamp(y / Math.max(height, 1)),
  });
  const hueAt = (x: number): Hsv => ({
    ...hsv,
    h: Math.min(clamp(x / Math.max(width, 1)) * 360, 359),
  });
  // JS-thread callbacks: the colour is React state. `minDistance(0)` takes
  // a tap as well as a drag.
  const squarePan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((event) => move(squareAt(event.x, event.y)))
    .onUpdate((event) => move(squareAt(event.x, event.y)));
  const huePan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((event) => move(hueAt(event.x)))
    .onUpdate((event) => move(hueAt(event.x)));
  const step = (change: Partial<Hsv>) => move({ ...hsv, ...change });
  // Where the thumbs sit: saturation across and brightness up the square,
  // the hue along the bar.
  const squareX = hsv.s * width;
  const squareY = (1 - hsv.v) * height;
  const hueX = (hsv.h / 360) * width;

  return (
    <View style={styles.custom} onLayout={onLayout}>
      <GestureDetector gesture={squarePan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={ROLE_COLOR_PICKER_COPY.square}
          accessibilityValue={{
            text: `Saturation ${percent(hsv.s)}%, brightness ${percent(hsv.v)}%`,
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) =>
            step({
              v: clamp(
                hsv.v +
                  (event.nativeEvent.actionName === "increment" ? 0.1 : -0.1),
              ),
            })
          }
          style={styles.square}
        >
          {width > 0 ? (
            <Svg width={width} height={height}>
              <Defs>
                <LinearGradient id="sat" x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={SQUARE_LIGHT} />
                  <Stop offset="1" stopColor={pure} />
                </LinearGradient>
                <LinearGradient id="val" x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor={SQUARE_DARK} stopOpacity="0" />
                  <Stop offset="1" stopColor={SQUARE_DARK} stopOpacity="1" />
                </LinearGradient>
              </Defs>
              <Rect width={width} height={height} fill="url(#sat)" />
              <Rect width={width} height={height} fill="url(#val)" />
            </Svg>
          ) : null}
          <Thumb
            hex={hsvToHex(hsv)}
            at={{ left: squareX, top: squareY, height: 0 }}
          />
        </View>
      </GestureDetector>
      <GestureDetector gesture={huePan}>
        <View
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel={ROLE_COLOR_PICKER_COPY.hue}
          accessibilityValue={{ text: `${Math.round(hsv.h)} degrees` }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(event) =>
            step({
              h:
                (hsv.h +
                  (event.nativeEvent.actionName === "increment" ? 10 : -10) +
                  360) %
                360,
            })
          }
          style={styles.hueTouch}
        >
          {width > 0 ? (
            <Svg width={width} height={space[3]}>
              <Defs>
                <LinearGradient id="hue" x1="0" y1="0" x2="1" y2="0">
                  {ROLE_COLOR_HUE_STOPS.map((h) => (
                    <Stop
                      key={h}
                      offset={String(h / 360)}
                      stopColor={hsvToHex({ h, s: 1, v: 1 })}
                    />
                  ))}
                </LinearGradient>
              </Defs>
              <Rect
                width={width}
                height={space[3]}
                rx={space[3] / 2}
                fill="url(#hue)"
              />
            </Svg>
          ) : null}
          <Thumb hex={pure} at={{ left: hueX, top: 0, bottom: 0 }} />
        </View>
      </GestureDetector>
      <Field
        label={ROLE_COLOR_PICKER_COPY.hex}
        error={custom.hexInvalid ? custom.note : null}
      >
        <TextField
          value={custom.hexText}
          onChangeText={custom.setHexText}
          onSubmitEditing={custom.commitHex}
          onBlur={custom.commitHex}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
        />
      </Field>
      {!custom.hexInvalid && custom.note ? (
        <Text accessibilityLiveRegion="polite" style={styles.note}>
          {custom.note}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  colors: { gap: space[4] },
  custom: { gap: space[3] },
  square: {
    width: "100%",
    aspectRatio: SQUARE_ASPECT,
    // The thumb sits over the edge at the ends, as web's does.
    overflow: "visible",
  },
  hueTouch: { height: size.touch, justifyContent: "center" },
  thumbAt: {
    position: "absolute",
    width: 0,
    alignItems: "center",
    justifyContent: "center",
    overflow: "visible",
  },
  thumb: {
    width: size.icon,
    height: size.icon,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: color.text,
  },
  note: { ...text("small"), color: color.textMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space[3] },
  swatch: {
    width: size.controlLarge,
    height: size.controlLarge,
    borderRadius: size.controlLarge,
  },
  swatchHeld: { borderWidth: 2, borderColor: color.text },
});
