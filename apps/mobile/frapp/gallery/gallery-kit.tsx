import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { color, faceTint, size, space, text } from "@repo/theme/phone";

/**
 * The gallery's own furniture and its sample content. The content is made
 * up the way the boards' is: the chapter is "Northfield" and the people are
 * nobody.
 */
export type Say = (what: string) => void;

export const PEOPLE = [
  { id: "mk", name: "Maya Kim", meta: "Recruitment Chair · Fall 2025" },
  { id: "ch", name: "Cole Hartman", meta: "Treasurer · Fall 2024" },
  { id: "je", name: "Jordan Ellis", meta: "Fall 2025" },
  { id: "do", name: "Devin Okafor", meta: "Fall 2026" },
  {
    id: "long",
    name: "Bartholomew Featherstonehaugh-Montgomery the Third",
    meta: "Scholarship and Academic Standards Chair · Spring 2024",
  },
] as const;

/** A person's tint, the way a screen gets one from `avatarTintFor`. */
export function tintOf(index: number) {
  return faceTint[index % faceTint.length]!;
}

export const ROLES = [
  "President",
  "Vice President",
  "Treasurer",
  "Recording Secretary",
  "Corresponding Secretary",
  "Historian",
  "Recruitment Chair",
  "Risk Manager",
  "House Manager",
  "Scholarship Chair",
  "Social Chair",
  "Philanthropy Chair",
] as const;

/** One part of the gallery: a small muted title and what it shows. */
export function Section({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Controls side by side, wrapping, inside the screen's inset. */
export function Line({ children }: { children: ReactNode }) {
  return <View style={styles.line}>{children}</View>;
}

/** Controls one under another, inside the screen's inset. */
export function Stack({ children }: { children: ReactNode }) {
  return <View style={styles.stack}>{children}</View>;
}

/** What a sample is, in a few words. */
export function Note({ children }: { children: string }) {
  return <Text style={styles.note}>{children}</Text>;
}

const styles = StyleSheet.create({
  section: { marginTop: space[6], gap: space[2.5] },
  sectionTitle: {
    ...text("label", "semibold"),
    color: color.textMuted,
    paddingHorizontal: size.screenInset,
  },
  line: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: space[2.5],
    paddingHorizontal: size.screenInset,
  },
  stack: { gap: space[3], paddingHorizontal: size.screenInset },
  note: {
    ...text("small"),
    color: color.textFaint,
    paddingHorizontal: size.screenInset,
  },
});
