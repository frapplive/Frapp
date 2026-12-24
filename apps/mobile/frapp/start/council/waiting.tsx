import { StyleSheet, View } from "react-native";
import type { CouncilFlow } from "@repo/hooks/use-council-flow";
import { COUNCIL_SETUP_TITLE, START_WORDS } from "@repo/validation";
import { color, space } from "../../theme";
import { Button } from "../../ui/button";
import { Symbol } from "../../ui/symbol";
import { Card, RowWords } from "../find/over-panel";

/** The council is there. Where its approval goes, and into it meanwhile. */
export function Waiting({ flow }: { flow: CouncilFlow }) {
  return (
    <>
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
        label={COUNCIL_SETUP_TITLE}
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
