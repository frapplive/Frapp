import { StyleSheet, View } from "react-native";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { START_WORDS } from "@repo/validation";
import { color, space } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Symbol } from "@repo/ui/phone/symbol";
import { AppAhead } from "../app-ahead";
import { Card, RowWords } from "../find/over-panel";

/** The council is there. Where its approval goes, and into it meanwhile. */
export function Waiting({ flow }: { flow: CouncilFlow }) {
  return (
    <>
      {/* The app is what comes next. */}
      <AppAhead />
      {flow.approvalEmail ? (
        <Card>
          <View accessible style={styles.email}>
            <Symbol name="email" tint={color.textMuted} />
            <RowWords
              title={flow.approvalEmail}
              detail={START_WORDS.willEmail}
            />
          </View>
        </Card>
      ) : null}
      <Button
        wide
        variant="main"
        label={START_WORDS.setUpYourCouncil}
        pending={flow.enteringId !== null}
        onPress={flow.enter}
      />
    </>
  );
}

const styles = StyleSheet.create({
  email: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[3.5],
  },
});
