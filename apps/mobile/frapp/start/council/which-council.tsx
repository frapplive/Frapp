import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "../../ui/button";
import { Card, CardRow, Opens, RowWords } from "../find/over-panel";

/**
 * The councils a school can have: the ones on Frapp already, each asked to
 * join from its row, and the ones there are to start.
 */
export function WhichCouncil({ flow }: { flow: CouncilFlow }) {
  const { existing, types } = flow;
  const start = (
    <Card>
      {types.map(({ type, label }, index) => (
        <CardRow
          key={type}
          track="start-council: pick a council"
          label={label}
          ruled={index > 0}
          onPress={() => flow.pickType(type)}
        >
          <RowWords title={label} />
          <Opens />
        </CardRow>
      ))}
    </Card>
  );
  if (existing.length === 0) return start;
  return (
    <>
      <Named title={START_WORDS.councilsThere}>
        <Card>
          {existing.map((council, index) => {
            const { id, name, started_by_name: by, standing } = council;
            const mine = standing === "member";
            const words = mine
              ? START_WORDS.openCouncil
              : standing === "asked"
                ? START_WORDS.asked
                : START_WORDS.ask;
            return (
              <View key={id} style={[styles.row, index > 0 && styles.ruled]}>
                <RowWords
                  title={name}
                  detail={by ? START_WORDS.startedBy(by) : null}
                />
                <Button
                  label={words}
                  accessibilityLabel={`${words}, ${name}`}
                  track={
                    mine ? "start-council: open" : "start-council: ask to join"
                  }
                  pending={
                    standing === "asked" ||
                    flow.askingId === id ||
                    flow.enteringId === id
                  }
                  onPress={() =>
                    mine ? flow.enterOther(council) : flow.ask(council)
                  }
                />
              </View>
            );
          })}
        </Card>
      </Named>
      <Named title={START_WORDS.councilsNew}>{start}</Named>
    </>
  );
}

function Named({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.named}>
      <Text accessibilityRole="header" style={styles.heading}>
        {title}
      </Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  named: { gap: space[1.5] },
  heading: {
    ...text("meta", "semibold"),
    paddingHorizontal: space[3.5],
    color: color.textMuted,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    minHeight: size.composer,
    paddingVertical: space[2.5],
    paddingLeft: space[3.5],
    paddingRight: space[2],
  },
  ruled: { borderTopWidth: 1, borderTopColor: color.line },
});
