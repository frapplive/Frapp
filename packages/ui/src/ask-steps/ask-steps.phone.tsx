import { ASK_STEP_SYMBOLS } from "@repo/hooks/ask-symbols";
import { space } from "@repo/theme/phone";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { Crest } from "../crest/crest.phone";
import { colorsOf, phoneLook } from "../look/phone";
import { pressTag } from "../press-name/press-name.phone";
import { Symbol } from "../symbol/symbol.phone";
import { touchReach } from "../touch/touch.phone";
import { ReadStep } from "../turn/turn.phone";
import { askStepsLook } from "./ask-steps.look";
import {
  ASK_STEPS_TRACK,
  askStepsDrawn,
  askStepsLabel,
  type AskStepsProps,
} from "./ask-steps.model";

const ui = phoneLook(askStepsLook);
/** Drawn a line tall; a touch answers across 44. */
const REACH = touchReach(space[7]);
const symbol = ui("symbol");

/** What Frapp is doing, then how long it thought, which opens what it read. */
export function AskSteps(props: AskStepsProps) {
  const [open, setOpen] = useState(false);
  const line = askStepsDrawn(props);
  if (!line) return null;
  const now = line.thinking ? "thinking" : undefined;
  const at = (pressed: boolean) =>
    ui("line", { now, press: pressed ? "fade" : undefined });
  const rest = at(false);
  const ink = colorsOf(rest).color;
  const said = ui("words", { now });
  const words = (
    <Text {...said} style={[said.style, { color: ink }]} numberOfLines={1}>
      {line.words}
    </Text>
  );
  if (line.rows.length === 0) {
    return (
      <View {...rest}>
        {line.thinking ? <Crest light="breathing" /> : null}
        {words}
      </View>
    );
  }
  return (
    <View>
      <Pressable
        {...pressTag(ASK_STEPS_TRACK)}
        testID={rest.testID}
        accessibilityRole="button"
        accessibilityLabel={askStepsLabel(line.words, open)}
        accessibilityState={{ expanded: open }}
        hitSlop={REACH}
        onPress={() => setOpen((was) => !was)}
        style={({ pressed }) => at(pressed).style}
      >
        {words}
        <Symbol name={open ? "collapse" : "expand"} size="small" tint={ink} />
      </Pressable>
      {open ? (
        <View {...ui("steps")}>
          {line.rows.map((row, index) => (
            <View key={row.kind} accessible accessibilityLabel={row.words}>
              <ReadStep
                icon={
                  <View {...symbol}>
                    <Symbol
                      name={ASK_STEP_SYMBOLS[row.kind]}
                      size="small"
                      tint={colorsOf(symbol).color}
                    />
                  </View>
                }
                words={row.words}
                failed={row.failed}
                last={index === line.rows.length - 1}
              />
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
