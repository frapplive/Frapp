import { useState, type ReactNode } from "react";
import {
  Image,
  type LayoutChangeEvent,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SIGN_IN_WORDS } from "@repo/hooks/sign-in";
import { JOIN_WORDS } from "@repo/validation";
import { HOUSE_SMALLEST } from "@repo/validation/house";
import { KeyboardAvoidingArea } from "@/lib/keyboard";
import { useKeyboardUp } from "@/lib/use-keyboard-up";
import { color, opacity, radius, size, space, text } from "../../theme";
import { systemAvatar } from "../../chat/system-avatar";
import { Skeleton, SkeletonLine } from "../../ui/states";
import { Wash } from "../../ui/wash";
import { House } from "../house";

/**
 * What every onboarding screen on the phone stands on (`M-Join`, `M-Found`,
 * `N-InviteStates`): the ground and Frapp's wash, the words at the top, the
 * house in the space left, what the screen asks under it, and the sheet at
 * the foot with the ways in. Web's `apps/web/frapp/onboarding/join/join-frame.tsx`
 * at a phone's width. Nothing of the app is around it: no tab bar, no header.
 *
 * It fits the screen (Paul, 2026-12-18: "I can LITERALLY SCROLL THE PAGE"):
 * the house is drawn in whatever height the words, the body and the sheet
 * leave, and steps aside when that is too little. Only when even that can't
 * fit (a small phone at a large text size, a long list in the body) does the
 * page scroll, so every button can still be reached.
 *
 * When the keyboard opens, the sheet rides up on it and the house steps aside,
 * so the field being typed in stays in view (Paul, 2026-12-18: "I can't see
 * what I'm typing").
 *
 * `keepHouse` is for a screen whose house slot is what it is about (the
 * chapter street, the colour preview): it is always drawn, at full width, and
 * the page scrolls when it can't fit.
 *
 * `dimmed` sinks the screen under a sheet (`mf3`: Bring them in slides up
 * over the dimmed house); the sheet itself is drawn in the layer above, so
 * its keyboard leaves the house alone.
 */
export function JoinFrame({
  label,
  heading,
  house,
  body,
  panel,
  keepHouse = false,
  dimmed = false,
}: {
  /** What this screen is, for a screen reader. */
  label: string;
  /** The mark, the eyebrow, the title and the line under it. */
  heading: ReactNode;
  /** The house, drawn to fit the width and height the frame gives it. */
  house: (width: number, height: number) => ReactNode;
  /** What the screen asks between the house and the sheet (founding's search, its colours). */
  body?: ReactNode;
  /** The count and the buttons; null draws no sheet. */
  panel: ReactNode;
  /** The house slot is the screen's content, not its picture: never fitted or set aside. */
  keepHouse?: boolean;
  dimmed?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const { width, height: windowHeight } = useWindowDimensions();
  const keyboardUp = useKeyboardUp();
  const [view, setView] = useState(0);
  const [content, setContent] = useState(0);
  const [parts, setParts] = useState({ heading: 0, body: 0, panel: 0 });
  const measure =
    (part: keyof typeof parts) =>
    ({ nativeEvent }: LayoutChangeEvent) => {
      const height = Math.round(nativeEvent.layout.height);
      setParts((now) =>
        now[part] === height ? now : { ...now, [part]: height },
      );
    };

  const top = insets.top + space[6];
  // The home indicator's inset is padded at the foot even with the keyboard
  // up: the keyboard area lifts the screen by the keyboard less that inset.
  const foot = panel ? 0 : insets.bottom + space[4];
  // The heading, the house, the body and the sheet, a gap between each.
  const gaps = space[6] * (1 + (body ? 1 : 0) + (panel ? 1 : 0));
  // Until the parts are measured the house is drawn unseen, at the window's
  // height, so it is in place (and its lights already coming on) by the
  // first frame that shows it.
  // A part that is gone keeps its last measure, since nothing lays it out
  // again, so only a part that is drawn counts.
  const bodyHeight = body ? parts.body : 0;
  const panelHeight = panel ? parts.panel : 0;
  const measured =
    keepHouse ||
    (view > 0 &&
      (heading === null || parts.heading > 0) &&
      (!panel || parts.panel > 0));
  const houseHeight = keepHouse
    ? Infinity
    : Math.floor(
        (view || windowHeight) -
          top -
          foot -
          gaps -
          parts.heading -
          bodyHeight -
          panelHeight,
      );
  const houseWidth = Math.max(0, width - size.screenInset * 2);
  const drawHouse =
    keepHouse || ((!keyboardUp || dimmed) && houseHeight >= HOUSE_SMALLEST);
  const overflows = content > view + 1;

  return (
    <View
      style={styles.frame}
      accessibilityLabel={label}
      importantForAccessibility={dimmed ? "no-hide-descendants" : "auto"}
      accessibilityElementsHidden={dimmed}
    >
      <Wash />
      <KeyboardAvoidingArea atScreenBottom style={styles.fill}>
        <ScrollView
          style={[styles.fill, dimmed && styles.dimmed]}
          contentContainerStyle={[
            styles.content,
            { paddingTop: top, paddingBottom: foot },
          ]}
          onLayout={({ nativeEvent }) =>
            setView(Math.round(nativeEvent.layout.height))
          }
          onContentSizeChange={(_, height) => setContent(Math.round(height))}
          scrollEnabled={overflows && !dimmed}
          bounces={overflows}
          alwaysBounceVertical={false}
          showsVerticalScrollIndicator={overflows}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.heading} onLayout={measure("heading")}>
            {heading}
          </View>
          <View
            testID="join-frame-house"
            style={[styles.house, !measured && styles.unseen]}
          >
            {drawHouse ? house(houseWidth, houseHeight) : null}
          </View>
          {body ? (
            <View style={styles.body} onLayout={measure("body")}>
              {body}
            </View>
          ) : null}
          {panel ? (
            <View
              style={[
                styles.panel,
                { paddingBottom: insets.bottom + space[5] },
              ]}
              onLayout={measure("panel")}
            >
              {panel}
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingArea>
    </View>
  );
}

/**
 * The words every onboarding screen opens with: the eyebrow, the title and
 * the line under it. The first screens (sign-in and Welcome back) stand a
 * mark over them, Frapp's or the chapter's, and centre the lot.
 */
export function JoinHeading({
  eyebrow,
  title,
  line,
  lead,
  mark,
  gold = false,
}: {
  eyebrow?: string | null;
  title: string;
  line?: string | null;
  /** The face or mark beside the line. */
  lead?: ReactNode;
  /** A mark over the words, which centres them (`FrappMark`, `ChapterMark`). */
  mark?: ReactNode;
  /** Frapp speaking, before it knows the chapter: the eyebrow is gold. */
  gold?: boolean;
}) {
  const centred = mark !== undefined;
  return (
    <>
      {mark ? <View style={styles.mark}>{mark}</View> : null}
      {eyebrow ? (
        <Text
          style={[
            styles.eyebrow,
            gold && styles.gold,
            centred && styles.centred,
          ]}
        >
          {eyebrow}
        </Text>
      ) : null}
      <Text
        accessibilityRole="header"
        style={[styles.title, centred && styles.centred]}
      >
        {title}
      </Text>
      {line ? (
        <View style={[styles.lineRow, centred && styles.lineCentred]}>
          {lead}
          <Text style={styles.line} numberOfLines={1}>
            {line}
          </Text>
        </View>
      ) : null}
    </>
  );
}

/**
 * Frapp's mark, the crest gold on charcoal as the app icon draws it, over
 * the first screen's words before Frapp knows the chapter. The mark keeps
 * its own colours, never the chapter's (`spec/ui/brand-identity.md` § 2).
 */
export function FrappMark() {
  return (
    <Image
      source={systemAvatar()}
      accessibilityLabel={SIGN_IN_WORDS.eyebrow}
      style={styles.frappMark}
    />
  );
}

/** A line in the panel: the count, a case's own sentence. */
export function PanelLine({
  children,
  tone = "muted",
}: {
  children: string;
  tone?: "muted" | "faint" | "bad" | "ok";
}) {
  return (
    <Text
      accessibilityRole={tone === "bad" ? "alert" : undefined}
      style={[styles.panelLine, TONE[tone]]}
    >
      {children}
    </Text>
  );
}

/**
 * The screen while the invite and the session are read: the outline, quiet,
 * and the still shape of the words and of the panel. Nothing on it says what
 * the visitor has until the reads are in. The panel is held at its usual
 * height (a line, the main button, the Terms line), so the panel doesn't pop
 * in under the house when they are (#3436).
 */
export function JoinHolding() {
  return (
    <JoinFrame
      label={JOIN_WORDS.noChapterEyebrow}
      heading={
        <Skeleton label={JOIN_WORDS.noChapterEyebrow}>
          <View style={styles.holding}>
            <SkeletonLine width="medium" />
            <SkeletonLine width="long" />
            <SkeletonLine width="medium" />
          </View>
        </Skeleton>
      }
      house={(width, height) => (
        <House state="empty" width={width} height={height} />
      )}
      panel={
        <View
          testID="join-holding-panel"
          style={styles.holdingPanel}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <SkeletonLine width="long" size="meta" />
          <View style={styles.holdingButton} />
          <SkeletonLine width="medium" size="meta" />
        </View>
      }
    />
  );
}

const TONE = StyleSheet.create({
  muted: { color: color.textMuted },
  faint: { ...text("caption"), color: color.textFaint },
  bad: { color: color.bad },
  ok: { color: color.ok },
});

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: color.ground },
  fill: { flex: 1 },
  dimmed: { opacity: opacity.away },
  unseen: { opacity: opacity.hidden },
  content: { flexGrow: 1, gap: space[6] },
  heading: { gap: space[2], paddingHorizontal: size.screenInset },
  // The space the others leave; the house sits in its middle.
  house: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: size.screenInset,
  },
  body: { gap: space[3], paddingHorizontal: size.screenInset },
  // The sheet at the foot, edge to edge, as a phone sheet rises.
  panel: {
    gap: space[3],
    paddingTop: space[5],
    paddingHorizontal: space[5],
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: 1,
    borderColor: color.line,
    backgroundColor: color.pane,
  },
  mark: { alignItems: "center", marginBottom: space[2] },
  frappMark: {
    width: size.quickAction,
    height: size.quickAction,
    borderRadius: radius.group,
  },
  centred: { textAlign: "center" },
  lineCentred: { justifyContent: "center" },
  eyebrow: { ...text("meta", "semibold"), color: color.textMuted },
  gold: { color: color.houseGold },
  title: { ...text("display", "bold"), color: color.text },
  lineRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  line: { ...text("meta"), color: color.textMuted, flexShrink: 1 },
  panelLine: { ...text("meta"), textAlign: "center" },
  holding: { gap: space[3] },
  // The panel's own gap, its lines centred as `PanelLine` and the Terms line are.
  holdingPanel: { gap: space[3], alignItems: "center" },
  // Where the panel's main button will be, at its size.
  holdingButton: {
    alignSelf: "stretch",
    height: size.controlLarge,
    borderRadius: radius.button,
    backgroundColor: color.fillActive,
  },
});
