import { type ReactNode, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import * as WebBrowser from "expo-web-browser";
import { START_WORDS } from "@repo/validation";
import { PRIVACY_LINK, TERMS_LINK } from "@/lib/more/legal";
import { color, opacity, radius, size, space, text } from "@repo/theme/phone";
import { pressState, pressTag } from "../ui/press-name";
import { useSays } from "../ui/says";
import { Aside } from "./stage";

/** The narrowest phones, where the words over a field are what gives way. */
const NARROW = 350;

/**
 * What a step says: its title and the line under it. They step aside for the
 * keyboard, which leaves the house and the field, unless they are what the
 * field is about (`stays`: where a code went), and there a narrow phone drops
 * the title too.
 *
 * `you` ends the title with the reader, drawn as a chat draws a ping of them:
 * a view of its own, since text inside text gets no round corners and no pad.
 *
 * `said` takes the words away and keeps their place: they were true until the
 * reader did their part.
 */
export function Says({
  title,
  you = null,
  line,
  stays = false,
  said = false,
}: {
  title: string;
  you?: { ink: string; tint: string } | null;
  line?: string | null;
  stays?: boolean;
  said?: boolean;
}) {
  const narrow = useWindowDimensions().width <= NARROW;
  const type = [styles.title, (stays || narrow) && styles.titleSmall];
  const heading = you ? (
    <View
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${title}${START_WORDS.you}`}
      style={styles.titleWithYou}
    >
      <Text style={type}>{title.trimEnd()}</Text>
      <View style={[styles.you, { backgroundColor: you.tint }]}>
        <Text style={[type, { color: you.ink }]}>{START_WORDS.you}</Text>
      </View>
    </View>
  ) : (
    <Text accessibilityRole="header" style={type}>
      {title}
    </Text>
  );
  const under = line ? <Text style={styles.line}>{line}</Text> : null;
  if (stays) {
    return (
      <>
        {narrow ? <Aside>{heading}</Aside> : heading}
        {under ? <View style={styles.under}>{under}</View> : null}
      </>
    );
  }
  return (
    <Aside>
      <View
        style={[styles.says, said && styles.said]}
        accessibilityElementsHidden={said}
        importantForAccessibility={said ? "no-hide-descendants" : "auto"}
      >
        {heading}
        {under}
      </View>
    </Aside>
  );
}

/**
 * The quiet way on: words under the main button, never a second full button
 * (Paul, 2026-12-23: "Make the "later" options in onboarding a subtle option
 * below. Not another full button").
 */
export function Later({
  label,
  onPress,
  held = false,
  track,
  strong = false,
  lead = null,
}: {
  label: string;
  onPress: () => void;
  /** It can't be done yet, and its words say when. */
  held?: boolean;
  /** Its recorded name, where the label is built at runtime. */
  track?: string;
  /** One of a pair with nothing over them (Find your chapter's). */
  strong?: boolean;
  /** Before its words: the logo they would change. */
  lead?: ReactNode;
}) {
  return (
    <Pressable
      {...pressTag(track ?? label, pressState(held, false))}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: held }}
      disabled={held}
      onPress={onPress}
      style={styles.later}
    >
      {({ pressed }) => (
        <>
          {lead}
          <Text
            style={[
              styles.laterWords,
              (strong || pressed) && styles.laterStrong,
              held && styles.laterHeld,
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

/**
 * Two quiet ways on, side by side with a hairline between them, or one under
 * the other where the phone's text is too large for both.
 */
export function LaterPair({ children }: { children: [ReactNode, ReactNode] }) {
  const [stacked, setStacked] = useState(false);
  return (
    <Aside>
      <View style={styles.pair}>
        <View style={styles.way}>{children[0]}</View>
        {/* Out of sight, not gone: its room is what the line is measured with. */}
        <View style={[styles.hairline, stacked && styles.hairlineAway]} />
        <View
          style={styles.way}
          onLayout={({ nativeEvent }) => setStacked(nativeEvent.layout.y > 0)}
        >
          {children[1]}
        </View>
      </View>
    </Aside>
  );
}

/**
 * What was refused, under the code it is about, and said to a screen reader. A
 * labelled field says it in its label's place (`Field`'s `wrong`). Its line is
 * there before it says anything, so nothing moves as it comes and goes (#8311).
 */
export function Refused({ children }: { children: string | null }) {
  useSays(children);
  return (
    <Text
      accessible={children !== null}
      importantForAccessibility={children === null ? "no" : "auto"}
      style={styles.refused}
    >
      {children ?? BLANK}
    </Text>
  );
}

/** Holds a line at whatever size the phone draws its text. */
const BLANK = "\u00a0";

/**
 * The Terms line, with the two documents a press away: a press on the button
 * beside it agrees to them, so it is there whenever that can be pressed, over
 * the keyboard too.
 */
export function TermsLine() {
  const { lead, terms, middle, privacy, tail } = START_WORDS.terms;
  const open = (url: string) => void WebBrowser.openBrowserAsync(url);
  return (
    <Text style={styles.terms}>
      {lead}
      <Text
        accessibilityRole="link"
        style={styles.link}
        onPress={() => open(TERMS_LINK.url)}
      >
        {terms}
      </Text>
      {middle}
      <Text
        accessibilityRole="link"
        style={styles.link}
        onPress={() => open(PRIVACY_LINK.url)}
      >
        {privacy}
      </Text>
      {tail}
    </Text>
  );
}

const styles = StyleSheet.create({
  says: { gap: space[1] },
  said: { opacity: opacity.hidden },
  title: {
    ...text("displaySmall", "semibold"),
    color: color.text,
    textAlign: "center",
  },
  titleSmall: { ...text("heading") },
  // A word's space between the two, and the ping under them on a line of its
  // own where the phone's text is too large for both.
  titleWithYou: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: space[1.5],
  },
  you: { paddingHorizontal: space[1], borderRadius: radius.chip },
  // Closer to the title it is about than one thing is to the next.
  under: { marginTop: -space[2.5] },
  line: { ...text("body"), color: color.textMuted, textAlign: "center" },
  later: {
    flexDirection: "row",
    gap: space[2],
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
    minHeight: size.touch,
    maxWidth: "100%",
    paddingHorizontal: space[4],
    // Its touch is taller than its words, which sit close under the button.
    marginTop: -space[1],
    marginBottom: -space[1.5],
  },
  laterWords: {
    ...text("label", "medium"),
    flexShrink: 1,
    color: color.textMuted,
    textAlign: "center",
  },
  laterStrong: { color: color.text },
  laterHeld: { color: color.textFaint, fontVariant: ["tabular-nums"] },
  pair: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[1],
  },
  hairline: {
    width: StyleSheet.hairlineWidth,
    marginVertical: space[2.5],
    backgroundColor: color.lineStrong,
  },
  hairlineAway: { backgroundColor: color.clear },
  way: { maxWidth: "100%" },
  refused: {
    ...text("meta"),
    marginVertical: -space[1],
    color: color.bad,
    textAlign: "center",
  },
  terms: {
    ...text("small"),
    maxWidth: size.pickerList,
    alignSelf: "center",
    paddingTop: space[0.5],
    color: color.textFaint,
    textAlign: "center",
  },
  link: { color: color.textMuted, textDecorationLine: "underline" },
});
