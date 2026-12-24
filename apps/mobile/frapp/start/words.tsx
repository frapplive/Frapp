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
import { color, size, space, text } from "../theme";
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
 */
export function Says({
  title,
  line,
  stays = false,
}: {
  title: ReactNode;
  line?: string | null;
  stays?: boolean;
}) {
  const narrow = useWindowDimensions().width <= NARROW;
  const heading = (
    <Text
      accessibilityRole="header"
      style={[styles.title, (stays || narrow) && styles.titleSmall]}
    >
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
      <View style={styles.says}>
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
        {children[0]}
        {/* Out of sight, not gone: its room is what the line is measured with. */}
        <View style={[styles.hairline, stacked && styles.hairlineAway]} />
        <View
          style={styles.second}
          onLayout={({ nativeEvent }) => setStacked(nativeEvent.layout.y > 0)}
        >
          {children[1]}
        </View>
      </View>
    </Aside>
  );
}

/**
 * What was refused, under the field it was typed in, and said to a screen
 * reader. Its line is there before it says anything, in the space a button
 * keeps from its field, so nothing moves as it comes and goes (#8311).
 */
export function Refused({
  apart = false,
  children,
}: {
  /** Quiet words come next and not a button, whose space it would be in. */
  apart?: boolean;
  children: string | null;
}) {
  useSays(children);
  return (
    <Text
      accessible={children !== null}
      importantForAccessibility={children === null ? "no" : "auto"}
      style={[styles.refused, apart && styles.apart]}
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
  title: {
    ...text("displaySmall", "semibold"),
    color: color.text,
    textAlign: "center",
  },
  titleSmall: { ...text("heading") },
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
  second: { maxWidth: "100%" },
  refused: {
    ...text("meta"),
    marginTop: -space[3],
    marginBottom: -space[3.5],
    color: color.bad,
    textAlign: "center",
  },
  apart: { marginTop: -space[1], marginBottom: -space[1] },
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
