import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import {
  FindCard,
  FindLine,
  FindRow,
  FindWords,
  Opens,
} from "@repo/ui/phone/find-card";
import { TermsLine } from "../words";

/**
 * The councils a school can have: the ones on Frapp already, each asked to
 * join from its row, over the Terms that asking agrees to, and the ones there
 * are to start.
 */
export function WhichCouncil({ flow }: { flow: CouncilFlow }) {
  const { existing, types } = flow;
  const start = (
    <FindCard>
      {types.map(({ type, label }, index) => (
        <FindRow
          key={type}
          track="start-council: pick a council"
          label={label}
          ruled={index > 0}
          onPress={() => flow.pickType(type)}
        >
          <FindWords title={label} />
          <Opens />
        </FindRow>
      ))}
    </FindCard>
  );
  if (existing.length === 0) return start;
  return (
    <>
      <Named title={START_WORDS.councilsThere}>
        <FindCard>
          {existing.map((council, index) => {
            const { id, name, started_by_name: by, standing } = council;
            const mine = standing === "member";
            const words = mine
              ? START_WORDS.openCouncil
              : standing === "asked"
                ? START_WORDS.asked
                : START_WORDS.ask;
            return (
              <FindLine key={id} ruled={index > 0}>
                <FindWords
                  title={name}
                  detail={by ? START_WORDS.startedBy(by) : null}
                />
                <Button
                  label={words}
                  says={`${words}, ${name}`}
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
              </FindLine>
            );
          })}
        </FindCard>
        {existing.some(({ standing }) => standing !== "member") ? (
          <TermsLine />
        ) : null}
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
});
