import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { TaskPageFact } from "@repo/hooks/use-task-page";
import { color, size, space, text } from "@repo/theme/phone";
import { FactSymbol } from "../ui/fact-symbol";
import type { SymbolName } from "../ui/symbol";

/** Each fact's symbol (#7897), web's `FACT_ICONS` kinds. */
const FACT_SYMBOLS: Record<TaskPageFact["kind"], SymbolName> = {
  repeats: "restart",
  photo: "camera",
  link: "link",
  points: "points",
  fixedDeadline: "lock",
};

/**
 * A task's head, and a posting's (#7840), web's `TaskHeadView`: the
 * eyebrow with the facts' symbols, the name large, the due, a quiet line
 * and the details.
 */
export function TaskHeadView({
  eyebrow,
  facts,
  title,
  due,
  dueUrgent,
  meta,
  description,
  children,
}: {
  eyebrow: string;
  facts: readonly TaskPageFact[];
  title: string;
  due: string;
  dueUrgent: boolean;
  meta: string | null;
  description: string | null | undefined;
  children?: ReactNode;
}) {
  return (
    <View style={[styles.inset, styles.head]}>
      <View style={styles.eyebrowLine}>
        <Text style={styles.eyebrow}>{eyebrow}</Text>
        {facts.map((fact) => (
          <FactSymbol
            key={fact.kind}
            icon={FACT_SYMBOLS[fact.kind]}
            word={fact.word}
            label={fact.label}
          />
        ))}
      </View>
      <Text accessibilityRole="header" style={styles.name}>
        {title}
      </Text>
      <Text style={[styles.due, dueUrgent && styles.urgent]}>{due}</Text>
      {meta ? <Text style={styles.meta}>{meta}</Text> : null}
      {description ? (
        <Text style={styles.description}>{description}</Text>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1] },
  eyebrow: { ...text("label"), color: color.textMuted },
  eyebrowLine: { flexDirection: "row", alignItems: "center", gap: space[2] },
  name: { ...text("display"), color: color.text },
  due: { ...text("body", "semibold"), color: color.text },
  urgent: { color: color.bad },
  meta: { ...text("meta"), color: color.textMuted },
  description: { ...text("body"), color: color.text, marginTop: space[2] },
});
