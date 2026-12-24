import { StyleSheet, Text, View } from "react-native";
import type { useCouncilAnswer } from "@repo/hooks";
import { ChapterMark } from "../shell/chapter-mark";
import { color, text } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";

/**
 * The question an invite or a request to join opens (#8875, #8916), from
 * Needs you and from Settings: web's
 * `apps/web/frapp/council/council-answer-dialog.tsx` on the phone. Back and
 * a tap outside leave it waiting, as Not now does.
 */
export function CouncilAnswerDialog({
  answer: { asking, close, answer },
}: {
  answer: ReturnType<typeof useCouncilAnswer>;
}) {
  if (!asking) return null;
  const invite = asking.kind === "council";
  return (
    <Dialog
      open
      onClose={close}
      track={invite ? "Council invite" : "Council request"}
      lead={
        invite ? (
          <Face name={null} shape="thing" size="large" symbol="council" />
        ) : (
          <ChapterMark name={asking.name} size="wide" tone="neutral" />
        )
      }
      title={asking.title}
      line={asking.line}
      actions={
        <>
          <View style={styles.apart}>
            <Button
              variant="quiet"
              label={asking.decline}
              track="Decline council link"
              onPress={() => answer("declined")}
            />
          </View>
          <Button
            variant="quiet"
            label={asking.later}
            track="Answer council link later"
            onPress={close}
          />
          <Button
            variant="main"
            label={asking.accept}
            track="Accept council link"
            onPress={() => answer("accepted")}
          />
        </>
      }
    >
      {asking.sees ? (
        <Text style={styles.sees}>{asking.sees}</Text>
      ) : asking.asker ? (
        <Group>
          <Row
            wrap
            lead={<Face name={asking.asker.name} size="medium" />}
            title={asking.asker.name}
            meta={asking.asker.detail || undefined}
          />
        </Group>
      ) : undefined}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  // Decline stands apart from the two that keep or accept it.
  apart: { marginRight: "auto" },
  sees: { ...text("body"), color: color.text },
});
