import { createContext, useContext, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LOCKED_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { HoverWord } from "./hover-word";
import { PLATE_INK, useOnPlate } from "./on-plate";
import { Symbol } from "@repo/ui/phone/symbol";

/**
 * Facts and things you change look different (Paul, 2026-12-14).
 * What the viewer can't change is drawn as a
 * fact: its value in plain words with a small lock, and the lock's word on
 * a tap says why. Never a greyed field, a greyed switch or a "Your role
 * can't…" sentence under the form. `disabled` stays for a moment a control
 * can't be used (offline, a save out).
 *
 * Web's are `apps/web/frapp/ui/locked.tsx`.
 */

/**
 * Why nothing under here can be changed ("Read only" on a chat only
 * chapter's settings page, #8877), or `null`. Every control that can be
 * `locked` reads it, so a page that locks whole says so once.
 */
const LockedHereContext = createContext<string | null>(null);
export const LockedHere = LockedHereContext.Provider;

/** The page's lock, or else the control's own. */
export function useLock(
  locked?: string | boolean | null,
): string | boolean | null {
  const here = useContext(LockedHereContext);
  return here ?? locked ?? null;
}

/**
 * The lock alone, after a value or a row's title. A button, so its word is
 * a tap away and read out as its name, like a status symbol: drawn at the
 * status button's size, and `HoverWord`'s reach brings it to the touch size.
 */
export function LockMark({
  why,
}: {
  /** Why it can't be changed: "Your rank or higher". */
  why?: string | null;
}) {
  const plate = useOnPlate();
  return (
    <HoverWord word={why || LOCKED_WORDS.why} style={styles.mark}>
      <Symbol
        name="lock"
        size="small"
        tint={plate ? PLATE_INK[plate].quiet : color.textFaint}
      />
    </HoverWord>
  );
}

/**
 * "View only" with the lock: a section header's `action`, for a part of a
 * page the viewer can read but not change. Its word on a tap is the reason. Nothing on a
 * page that locks whole, whose own row already says it.
 */
export function ViewOnly({ why }: { why?: string | null }) {
  const word = why || LOCKED_WORDS.why;
  if (useContext(LockedHereContext)) return null;
  return (
    <HoverWord
      word={word}
      name={`${LOCKED_WORDS.viewOnly}. ${word}`}
      style={styles.view}
    >
      <Symbol name="lock" size="small" tint={color.textFaint} />
      <Text style={styles.viewWord} numberOfLines={1}>
        {LOCKED_WORDS.viewOnly}
      </Text>
    </HoverWord>
  );
}

/**
 * A value as a fact, with the lock after it: a row's trailing end, in place
 * of the control the viewer can't use.
 */
export function LockedValue({
  children,
  why,
  tone = "muted",
}: {
  /** The value in words: "On", "30 days", "Founders". */
  children: ReactNode;
  why?: string | null;
  /** `body` where it stands in a field's place, under the field's label. */
  tone?: "muted" | "body";
}) {
  const plate = useOnPlate();
  return (
    <View style={styles.value}>
      <Text
        style={[
          styles.valueWord,
          tone === "body" || plate ? styles.valueBody : undefined,
          plate && { color: PLATE_INK[plate].words },
        ]}
        numberOfLines={1}
      >
        {children}
      </Text>
      <LockMark why={why} />
    </View>
  );
}

const styles = StyleSheet.create({
  mark: {
    width: size.statusButton,
    height: size.statusButton,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  view: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    minHeight: size.statusButton,
  },
  viewWord: { ...text("meta"), color: color.textFaint },
  value: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    minWidth: 0,
    gap: space[1],
  },
  valueWord: { ...text("label"), color: color.textMuted, flexShrink: 1 },
  valueBody: { ...text("body"), color: color.text },
});
