import { StyleSheet, Text, View } from "react-native";
import type { useCouncilAnswer } from "@repo/hooks";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";

/**
 * The question an invite or a request to join opens (#8875, #8916), from
 * Needs you and from Settings: web's
 * `apps/web/frapp/council/council-answer-dialog.tsx` on the phone. A sheet,
 * where its three answers fit on one line. Back, a drag down and a tap
 * outside leave it waiting, as Not now does.
 */
export function CouncilAnswerSheet({
  answer: { asking, close, answer },
}: {
  answer: ReturnType<typeof useCouncilAnswer>;
}) {
  if (!asking) return null;
  const invite = asking.kind === "council";
  return (
    <Sheet
      open
      onClose={close}
      label={asking.title}
      head={
        <>
          <View style={styles.lead}>
            {asking.mark ? (
              <ChapterMark {...markOf(asking.mark)} size="wide" />
            ) : (
              <Face name={null} shape="thing" size="large" symbol="council" />
            )}
          </View>
          <Text style={styles.title} accessibilityRole="header">
            {asking.title}
          </Text>
          <Text style={styles.line}>{asking.line}</Text>
        </>
      }
      track={invite ? "Council invite" : "Council request"}
      aside={{
        label: asking.later,
        track: "Answer council link later",
        onPress: close,
      }}
      options={
        <Button
          label={asking.decline}
          track="Decline council link"
          onPress={() => answer("declined")}
        />
      }
      commit={{
        label: asking.accept,
        track: "Accept council link",
        onPress: () => answer("accepted"),
      }}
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
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  lead: { flexDirection: "row", marginBottom: space[3] },
  title: { ...text("title"), color: color.text },
  line: { ...text("label"), color: color.textMuted, marginTop: space[1] },
  sees: { ...text("body"), color: color.text },
});
