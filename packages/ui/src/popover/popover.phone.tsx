import { motion, size, space, timing } from "@repo/theme/phone";
import { CONTROL_WORDS } from "@repo/validation";
import { type ReactNode, useEffect, useState } from "react";
import {
  Keyboard,
  Platform,
  type LayoutChangeEvent,
  Pressable,
  type StyleProp,
  StyleSheet,
  useWindowDimensions,
  type View,
  type ViewStyle,
} from "react-native";
import Animated, { FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { floatPanel, useGrow } from "../float/float.phone";
import { Layer } from "../layer/layer.phone";
import { type BesideAlign, besidePosition, type Box } from "./popover.model";

export type { BesideAlign, Box };

/**
 * Opens a pill's bubble: puts the keyboard away and measures the view
 * around the pill, so the bubble can stand beside it. With the keyboard up
 * it measures once the keyboard is down, since the pill moves as it goes
 * (the composer's Send rides on it); a keyboard that never says so is
 * waited for no longer than a sheet's settle.
 */
export function openBeside(node: View | null, setAt: (box: Box) => void): void {
  const measure = () => {
    if (node && typeof node.measureInWindow === "function") {
      node.measureInWindow((x, y, width, height) =>
        setAt({ x, y, width, height }),
      );
    } else {
      setAt({ x: 0, y: 0, width: 0, height: 0 });
    }
  };
  if (!Keyboard.isVisible()) {
    Keyboard.dismiss();
    measure();
    return;
  }
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    hidden.remove();
    clearTimeout(fallback);
    // A frame on, once what the keyboard's going moved (a sheet's foot
    // grows back as its field lets go) has been laid out.
    requestAnimationFrame(() => requestAnimationFrame(measure));
  };
  const hidden = Keyboard.addListener("keyboardDidHide", once);
  const fallback = setTimeout(once, timing.sheetSettle);
  Keyboard.dismiss();
}

const PANEL = floatPanel();

/**
 * How tall the keyboard stands, 0 while it is down, so a bubble that holds
 * a search line ends above it rather than under it.
 */
function useKeyboardHeight(bottomInset: number): number {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const show = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hide = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subscriptions = [
      // Android reports the keyboard less the navigation bar under it, as
      // the chat's menu finds (`keyboardFromScreenBottom`, which the fence
      // keeps out of this tree).
      Keyboard.addListener(show, (event) => {
        const reported = event?.endCoordinates?.height ?? 0;
        setHeight(
          Platform.OS === "android" ? reported + bottomInset : reported,
        );
      }),
      Keyboard.addListener(hide, () => setHeight(0)),
    ];
    return () => subscriptions.forEach((each) => each.remove());
  }, [bottomInset]);
  return height;
}

/**
 * The bubble a pill opens beside itself (Paul, 2026-12-11: picking a time
 * "should NOT be a sheet. It should show up next to the time"; and a short
 * picker's choices too, his pick the same day), as Apple Calendar opens a
 * time under the value tapped and Expedia's sort opens under its pill. It floats over
 * the screen in the new tree's layer, solid like a menu; a tap anywhere
 * outside it puts it away. Every change in it is the value at once, so it
 * has no Done.
 */
export function Popover({
  at,
  label,
  onClose,
  children,
  style,
  wide = false,
  align,
}: {
  at: Box | null;
  label: string | undefined;
  onClose: () => void;
  children: ReactNode;
  /** The bubble's own extra style: a list's least width. */
  style?: StyleProp<ViewStyle>;
  /**
   * As wide as the screen's content, under a whole row rather than a pill:
   * a form row's picker (`calendar/form-rows.tsx` `PickRow`) or a
   * suggested task's who chip (`events/action-item-who.tsx`).
   */
  wide?: boolean;
  align?: BesideAlign;
}) {
  const frame = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardHeight(insets.bottom);
  const [box, setBox] = useState<{ width: number; height: number } | null>(
    null,
  );
  const grow = useGrow(box !== null && at !== null);
  if (!at) return null;
  const inset = {
    top: insets.top + space[2],
    bottom: Math.max(insets.bottom, keyboard) + space[2],
    side: size.screenInset,
  };
  const place = besidePosition(
    at,
    box ?? { width: 0, height: 0 },
    frame,
    inset,
    align,
  );
  // It grows from the side the pill is on, under the pill's middle.
  const drawn = box ?? { width: 0, height: 0 };
  const origin = {
    transformOrigin: [
      Math.min(Math.max(at.x + at.width / 2 - place.left, 0), drawn.width),
      place.top >= at.y + at.height ? 0 : drawn.height,
      0,
    ],
  };
  return (
    <Layer onBack={onClose}>
      <Pressable
        style={StyleSheet.absoluteFill}
        accessibilityRole="button"
        accessibilityLabel={CONTROL_WORDS.close}
        onPress={onClose}
      />
      <Animated.View
        // Shown once it knows its own size, so it never flashes in the
        // wrong place, and grows from there.
        exiting={FadeOut.duration(motion.micro.duration)}
        testID={PANEL.testID}
        style={[
          PANEL.style,
          styles.bubble,
          {
            maxWidth: frame.width - inset.side - inset.side,
            maxHeight: frame.height - inset.top - inset.bottom,
          },
          wide && { width: frame.width - inset.side - inset.side },
          style,
          place,
          origin,
          grow,
          !box && styles.measuring,
        ]}
        accessibilityLabel={label}
        accessibilityViewIsModal
        onAccessibilityEscape={onClose}
        onLayout={(event: LayoutChangeEvent) => {
          const { width, height } = event.nativeEvent.layout;
          setBox({ width, height });
        }}
      >
        {children}
      </Animated.View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  bubble: { position: "absolute" },
  measuring: { opacity: 0 },
});
