import { space } from "@repo/theme/phone";
import { StyleSheet, Text } from "react-native";
import { NO_WORDS } from "../empty-line/empty-line.model";
import { phoneLook } from "../look/phone";
import { useSays } from "../says/says.phone";
import { refusedLook } from "./refused.look";
import type { RefusedProps } from "./refused.model";

const line = phoneLook(refusedLook)("line", { at: "under" });

/**
 * What was refused, under the code it is about, and said to a screen reader. A
 * labelled field says it in its label's place (`Field`'s `wrong`). Its line is
 * there before it says anything, so nothing moves as it comes and goes (#8311).
 */
export function Refused({ children }: RefusedProps) {
  useSays(children);
  return (
    <Text
      testID={line.testID}
      accessible={children !== null}
      importantForAccessibility={children === null ? "no" : "auto"}
      style={[line.style, styles.place]}
    >
      {children ?? NO_WORDS}
    </Text>
  );
}

const styles = StyleSheet.create({ place: { marginVertical: -space[1] } });
