import {
  type GestureResponderEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { BrandMarkName } from "@repo/hooks";
import { commitHaptic } from "@repo/ui/phone/haptics";
import { useGuardedBySwipe } from "@/lib/swipe-claim";
import { paper } from "@repo/theme/paper";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { BAR_EDGE } from "./bar-move";
import { useInBarRow } from "./bar-row";
import { BAR_WORD_MAX_SCALE } from "./bar-words";
import { BrandMark } from "./brand-marks";
import type { ControlSize } from "./control-size";
import { Glass } from "./glass";
import { holdHoverWord, useHoverWord } from "@repo/ui/phone/hover-word";
import { useOnHouse } from "@repo/ui/phone/stands-on";
import { pressState, pressTag } from "@repo/ui/phone/press-name";
import { useAccent } from "@repo/ui/phone/around";
import { Symbol, type SymbolName } from "@repo/ui/phone/symbol";
import { touchReach } from "@repo/ui/phone/touch";

type ButtonVariant =
  | "main"
  | "accent"
  | "quiet"
  | "danger"
  | "quietOn"
  | "quietOk"
  | "quietDanger"
  | "plain";

export type ButtonProps = {
  /** The words: a verb and its thing ("Mark done", "New event"). */
  label: string;
  /** The press, where it landed: a button that opens a menu opens it there. */
  onPress: (event: GestureResponderEvent) => void;
  /**
   * The same as web's button:
   *
   * - `main`: the screen's one main action, white.
   * - `accent`: the same in the chapter's colour, where the page has no bar
   *   to hold it: what Frapp Intelligence offers to make, and a bid vote's
   *   next step.
   * - `quiet`: everything worded beside it.
   * - `danger`: the confirming press of something that destroys, filled.
   * - `quietOn`: a quiet button whose thing is on, in the chapter's colour
   *   (the Filter button with filters on).
   * - `quietOk`: a quiet button that already holds a yes, in green (the
   *   hours beside someone marked here, #8758).
   * - `quietDanger`: a quiet button in red words, for the press that throws
   *   work away beside the one that keeps it (Discard, R9bPhones).
   * - `plain`: words with no edge, muted, for the quiet way on under a
   *   stack of buttons (sign-in's Have a password?, web's the same).
   */
  variant?: ButtonVariant;
  /**
   * `large` is 44, for a button that stands on its own; `small` is 32, only
   * inside a row or a line of chips, and still answers a touch across 44.
   * `stage` is 56, one of the two or three a page asks its question with.
   */
  size?: ControlSize | "stage";
  symbol?: SymbolName;
  /**
   * An outside account's mark before the words, in its owner's colours: the
   * ways in's Continue with Apple and Continue with Google.
   */
  brand?: BrandMarkName;
  /** Shown after the words: how many filters are on. */
  count?: number;
  /** A chevron after the words: a press opens a menu that changes them. */
  opensMenu?: boolean;
  /** With `opensMenu`: its menu is open. */
  menuOpen?: boolean;
  /** What a screen reader hears, when it is more than the words. */
  accessibilityLabel?: string;
  /**
   * The name its presses are recorded under (#8313), when the label is built
   * at runtime and could carry a member's name or a title. Fixed wording
   * needs none: the label is the name (`press-name`).
   */
  track?: string;
  /**
   * Why the action can't be done yet ("Add the link first"). The button is
   * greyed and stays pressable: a press says the reason instead of acting.
   * `null` or absent: it can be done.
   */
  unmet?: string | null;
  /** A request is in flight: dimmed in place, and a press does nothing. */
  pending?: boolean;
  /**
   * Fills its column, as the main button of each step before the app does
   * (`frapp/start/stage.tsx`).
   */
  wide?: boolean;
};

/** A small control is drawn 32 and answers a touch across 44. */
const SMALL_REACH = touchReach(size.controlSmall);
const SMALL_ICON_REACH = touchReach(size.controlSmall, {
  width: size.controlSmall,
});

const FILLED: Record<ButtonVariant, boolean> = {
  main: true,
  accent: true,
  danger: true,
  quiet: false,
  quietOn: false,
  quietOk: false,
  quietDanger: false,
  plain: false,
};

/**
 * A button, sized to its words, never stretched. A press on
 * the main action, or on the danger button that confirms, is a commit, and
 * is felt. In the bar's own row (`BarRow`) it is one of the bar's: as tall as
 * they are, and the main one in the chapter's colour.
 *
 * Held back (greyed until its requirement is met, or dimmed while its work
 * is in flight) it changes colour, as web's does, never its size or place.
 */
export function Button({
  label,
  onPress,
  variant = "quiet",
  size: step = "large",
  symbol,
  brand,
  count,
  opensMenu = false,
  menuOpen = false,
  accessibilityLabel,
  track,
  unmet = null,
  pending = false,
  wide = false,
}: ButtonProps) {
  const accent = useAccent();
  const onHouse = useOnHouse();
  const bar = useInBarRow();
  // Taken apart here: lint reads the whole object as a ref once one part of
  // it is handed to `ref`.
  const { anchor, show: say, node: reason } = useHoverWord();
  const greyed = unmet !== null;
  holdHoverWord(unmet);
  const held = greyed || pending;
  const filled = FILLED[variant];
  // In the chapter's colour, and greyed as a quiet one while it is held.
  const chapter = variant === "accent" || (variant === "main" && !!bar);
  const ink = held
    ? filled && !chapter && !bar
      ? color.onMainButton
      : // Faint, not off: a held quiet button is still read, so its label
        // clears 4.5:1 (#6924) on the fill it keeps.
        color.textFaint
    : variant === "quiet"
      ? color.text
      : variant === "plain"
        ? color.textMuted
        : variant === "quietDanger"
          ? color.bad
          : variant === "quietOn"
            ? accent.text
            : variant === "quietOk"
              ? color.ok
              : variant === "danger"
                ? color.onBad
                : chapter
                  ? accent.onPrimary
                  : color.onMainButton;

  const press = (event: GestureResponderEvent) => {
    if (pending) return;
    if (unmet !== null) {
      say(unmet);
      return;
    }
    // A commit is felt: the main action, and the press that confirms
    // something destructive.
    if (filled) commitHaptic();
    onPress(event);
  };
  // A slide that starts on the button, inside a screen-wide swipe (the Chat
  // list's), is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const guarded = useGuardedBySwipe(press) ?? undefined;

  return (
    // The anchor is a plain view so the reason can be placed beside the
    // button wherever it sits; `collapsable` keeps it measurable on Android.
    <View
      ref={anchor}
      collapsable={false}
      style={[
        styles.wrap,
        wide && styles.wide,
        bar === "share" && styles.shared,
      ]}
    >
      <Pressable
        {...pressTag(track ?? label, pressState(greyed, pending))}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityHint={unmet ?? undefined}
        accessibilityState={{
          disabled: held,
          busy: pending,
          expanded: opensMenu ? menuOpen : undefined,
        }}
        hitSlop={step === "small" ? SMALL_REACH : undefined}
        onPress={guarded}
        style={({ pressed }) => [
          styles.button,
          step === "small" && styles.buttonSmall,
          step === "stage" && styles.buttonStage,
          bar && styles.inBar,
          !filled && styles.quiet,
          variant === "plain" && styles.plain,
          variant === "plain" && bar === "own" && styles.plainInBar,
          variant === "quiet" && onHouse && styles.onHouse,
          held
            ? filled
              ? bar || chapter
                ? styles.quiet
                : styles.filledHeld
              : null
            : [
                chapter && {
                  backgroundColor: pressed ? accent.hover : accent.primary,
                },
                variant === "main" &&
                  !chapter &&
                  (pressed ? styles.mainPressed : styles.main),
                variant === "danger" &&
                  (pressed ? styles.dangerPressed : styles.danger),
                variant === "quietOn" && { backgroundColor: accent.subtleBg },
                variant === "quietOk" && styles.quietOk,
                // Last, so a press answers on every quiet variant.
                !filled && (pressed || menuOpen) && styles.quietPressed,
              ],
        ]}
      >
        {symbol ? <Symbol name={symbol} size="small" tint={ink} /> : null}
        {brand ? <BrandMark name={brand} tint={ink} /> : null}
        <Text
          style={[WORDS_AT[step], { color: ink }]}
          numberOfLines={1}
          // The bar's row is one height.
          maxFontSizeMultiplier={bar ? BAR_WORD_MAX_SCALE : undefined}
        >
          {label}
        </Text>
        {count === undefined ? null : (
          <Text style={[WORDS_AT[step], styles.count, { color: ink }]}>
            {count}
          </Text>
        )}
        {opensMenu ? <Symbol name="expand" size="small" tint={ink} /> : null}
      </Pressable>
      {reason}
    </View>
  );
}

type IconButtonProps = {
  symbol: SymbolName;
  /** What it does, for a screen reader: "Back to Calendar", "More for this event". */
  label: string;
  /** What follows the press, when the label alone doesn't say: Dismiss's "It returns…". */
  hint?: string;
  /** Its recorded name when the label is built at runtime (see `Button`'s). */
  track?: string;
  /** Takes the press, so a More button can open its menu where it was pressed. */
  onPress: (event: GestureResponderEvent) => void;
  /**
   * `glass` floats over a drawn sky: the start pages' Back. `filled` stands
   * on its own on a pane or a sheet, in the one control fill (a link's Copy
   * and Share, #8315). `plain` sits inside a row
   * or a bar, with no fill until pressed. The one thing a row does in
   * place (a due reminder's tick, #8301) is `filled`: a control never wears
   * an outline (#8315). `paper` is `plain` in ink, on a ticket's
   * bright end, and `card` in light ink, on the dark of a colored card.
   */
  surface?: "glass" | "filled" | "plain" | "paper" | "card";
  /** `on`: its thing is on, so it wears the chapter's colour. */
  tone?: "plain" | "on";
  /** Its menu or panel is open. */
  held?: boolean;
  /**
   * What it started is still running (a photo's save or share): it looks
   * held, says it is busy, and takes no second press.
   */
  busy?: boolean;
  /**
   * There is nothing for it to do right now (next week, on this one): it
   * stays where it is, greyed, and a press does nothing.
   */
  disabled?: boolean;
  /**
   * `large` is the touch size, 44. `small` is 32, for a row's own control;
   * its touch area still reaches 44.
   */
  size?: ControlSize;
};

/** A round button that is only a symbol everyone reads the same. */
export function IconButton({
  symbol,
  label,
  hint,
  track,
  onPress,
  surface = "plain",
  tone = "plain",
  held = false,
  busy = false,
  disabled = false,
  size: step = "large",
}: IconButtonProps) {
  const accent = useAccent();
  // A slide that starts on the button, inside a screen-wide swipe (the Chat
  // list's), is the swipe's, never a tap (`lib/swipe-claim.ts`).
  const press = useGuardedBySwipe(onPress) ?? undefined;
  const shape = step === "small" ? styles.iconSmall : styles.icon;
  const tint = disabled
    ? color.textOff
    : tone === "on"
      ? accent.text
      : surface === "paper"
        ? paper.ink
        : surface === "card"
          ? paper.inkLight
          : surface !== "plain" || held || busy
            ? color.text
            : color.textMuted;
  const face = (
    <Pressable
      {...pressTag(track ?? label)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{
        expanded: held || undefined,
        busy: busy || undefined,
        disabled: disabled || undefined,
      }}
      disabled={disabled}
      hitSlop={step === "small" ? SMALL_ICON_REACH : undefined}
      onPress={busy ? undefined : press}
      style={({ pressed }) => [
        shape,
        styles.iconCentre,
        surface === "filled" && styles.iconFilled,
        (pressed || held || busy) && HELD[surface],
      ]}
    >
      <Symbol name={symbol} tint={tint} />
    </Pressable>
  );
  return surface === "glass" ? <Glass style={shape}>{face}</Glass> : face;
}

const styles = StyleSheet.create({
  wrap: { flexShrink: 0 },
  wide: { alignSelf: "stretch" },
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[1.5],
    height: size.controlLarge,
    paddingHorizontal: space[5],
    borderRadius: radius.button,
  },
  inBar: { height: size.barControl, borderRadius: radius.full },
  shared: { flexGrow: 1 },
  // With no fill of its own its word is what is seen: a form's Cancel starts
  // under the form's title.
  plainInBar: { paddingHorizontal: space[5] - BAR_EDGE },
  buttonSmall: { height: size.controlSmall, paddingHorizontal: space[3] },
  buttonStage: { height: size.barRow },
  main: { backgroundColor: color.mainButton },
  mainPressed: { backgroundColor: color.mainButtonPressed },
  danger: { backgroundColor: color.bad },
  dangerPressed: { backgroundColor: color.badPressed },
  // One fill and no outline for every control that isn't the main action
  // (#8315), the fill a picker's pill, search and a field wear too.
  quiet: { backgroundColor: color.fillControl },
  onHouse: {
    borderWidth: 1,
    borderColor: color.controlEdge,
    backgroundColor: color.onHouseButton,
  },
  // A quiet control that says something is done: the good wash, no outline.
  quietOk: { backgroundColor: color.okWash },
  quietPressed: { backgroundColor: color.fillControlPressed },
  plain: { backgroundColor: color.clear },
  filledHeld: { backgroundColor: color.mainButtonOff },
  label: { ...text("body", "bold") },
  labelSmall: { ...text("label", "bold") },
  labelStage: { ...text("title", "bold") },
  count: { fontVariant: ["tabular-nums"] },
  icon: { width: size.touch, height: size.touch, borderRadius: radius.button },
  iconSmall: {
    width: size.controlSmall,
    height: size.controlSmall,
    borderRadius: radius.button,
  },
  iconCentre: { alignItems: "center", justifyContent: "center" },
  iconHeld: { backgroundColor: color.fillActive },
  iconFilled: { backgroundColor: color.fillControl },
  iconFilledHeld: { backgroundColor: color.fillControlPressed },
  iconPaperHeld: { backgroundColor: paper.label },
  iconCardHeld: { backgroundColor: paper.labelNight },
});

const HELD = {
  plain: styles.iconHeld,
  glass: styles.iconHeld,
  filled: styles.iconFilledHeld,
  paper: styles.iconPaperHeld,
  card: styles.iconCardHeld,
} as const;

const WORDS_AT = {
  small: styles.labelSmall,
  large: styles.label,
  stage: styles.labelStage,
} as const;
