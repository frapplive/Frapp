import {
  type RefObject,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import {
  type GestureResponderEvent,
  Keyboard,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { color, composerAnatomy, opacity, radius } from "@repo/theme/phone";
import { CONTROL_WORDS } from "@repo/validation";
import { holdHoverWord, useHoverWord } from "@repo/ui/phone/hover-word";
import type { MenuPoint } from "@repo/ui/phone/menu";
import { pressState, pressTag } from "@repo/ui/phone/press-name";
import { Symbol } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";

/**
 * Where a field's plus opens its menu: upward from the plus's top left
 * corner, so the menu stands over it and the field, never under the
 * keyboard. With the keyboard up the menu waits for it to go and measures
 * the plus where it then sits: the menu takes the screen, the keyboard drops
 * and the field falls to the foot, and a menu placed first was left floating
 * over a gap (Paul, 2026-12-14, Dev Log). iMessage and Slack put the
 * keyboard away for their plus too. The chat composer's plus and Ask's use
 * it.
 */
export function useMenuOverKeyboard() {
  const button = useRef<View>(null);
  const [at, setAt] = useState<MenuPoint | null>(null);
  const waits = useRef(false);
  const measure = (fallback?: MenuPoint) => {
    const view = button.current;
    if (view && typeof view.measureInWindow === "function") {
      view.measureInWindow((x, y) => setAt({ x, y }));
    } else if (fallback) {
      setAt(fallback);
    }
  };
  const open = (event: GestureResponderEvent) => {
    if (Keyboard.isVisible()) {
      waits.current = true;
      Keyboard.dismiss();
      return;
    }
    measure({ x: event.nativeEvent.pageX, y: event.nativeEvent.pageY });
  };
  // The keyboard is down: open a menu that waited for it, or move an open
  // one to where the plus now sits, a frame on so the field has settled.
  const keyboardDown = useEffectEvent(() => {
    if (!waits.current && at === null) return;
    waits.current = false;
    requestAnimationFrame(() => measure());
  });
  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidHide", () =>
      keyboardDown(),
    );
    return () => subscription.remove();
  }, []);
  return {
    /** The plus's own view, measured for where the menu opens. */
    button,
    at,
    open,
    close: () => {
      waits.current = false;
      setAt(null);
    },
  };
}

/**
 * A field's round plus, the chat composer's and Ask's: a press opens what
 * it holds (a menu over it, the GIF picker, or the chat's photo library
 * where the keyboard was). `button` is where a menu measures it from
 * (`useMenuOverKeyboard`).
 */
export function FieldPlus({
  button,
  label,
  track,
  open,
  closes = false,
  unmet = null,
  onPress,
  testID,
}: {
  button?: RefObject<View | null>;
  label: string;
  /** Its recorded name (`press-name`). */
  track: string;
  /** What it opened is showing: it stays held. */
  open: boolean;
  /** While open it is an X, and a press puts away what it opened. */
  closes?: boolean;
  /**
   * Why it opens nothing now ("Send the poll first"): grey, and a press says
   * it.
   */
  unmet?: string | null;
  onPress: (event: GestureResponderEvent) => void;
  testID: string;
}) {
  const { anchor, show: say, node: reason } = useHoverWord();
  holdHoverWord(unmet);
  const shuts = open && closes;
  return (
    <View ref={anchor} collapsable={false}>
      <View ref={button} collapsable={false} testID={testID}>
        <Pressable
          {...pressTag(track, pressState(unmet !== null, false))}
          accessibilityRole="button"
          accessibilityLabel={shuts ? CONTROL_WORDS.close : label}
          accessibilityHint={unmet ?? undefined}
          accessibilityState={{ expanded: open }}
          hitSlop={PLUS_REACH}
          onPress={(event) => {
            if (unmet !== null) {
              say(unmet);
              return;
            }
            onPress(event);
          }}
          style={({ pressed }) => [
            styles.plus,
            (pressed || open) && styles.plusHeld,
            unmet !== null && styles.plusUnmet,
          ]}
        >
          <Symbol
            name={shuts ? "close" : composerAnatomy.glyph.plus}
            tint={color.textMuted}
          />
        </Pressable>
      </View>
      {unmet === null ? null : reason}
    </View>
  );
}

const PLUS_REACH = touchReach(composerAnatomy.control, {
  width: composerAnatomy.control,
});

const styles = StyleSheet.create({
  plus: {
    width: composerAnatomy.control,
    height: composerAnatomy.control,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  plusHeld: { backgroundColor: color.fillActive },
  plusUnmet: { opacity: opacity.disabled },
});
