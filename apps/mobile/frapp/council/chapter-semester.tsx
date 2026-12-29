import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilCount,
  councilEventDay,
  councilSemester,
  type CouncilEventChapterDetail,
} from "@repo/hooks/council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { color, space, text } from "@repo/theme/phone";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { StatusSymbol } from "@repo/ui/phone/word-mark";

/** What a chapter was asked to send this semester, and whether it did. */
export function ChapterSemester({
  detail,
  counted = false,
}: {
  detail: Pick<CouncilEventChapterDetail, "semester">;
  /** Says how many were full, where nothing else on the page does. */
  counted?: boolean;
}) {
  const now = useNowDate();
  const semester = councilSemester(detail);
  if (!semester) return null;
  return (
    <View>
      <SectionHeader
        title={WORDS.semester}
        count={
          counted
            ? WORDS.semesterFull(semester.full, semester.events.length)
            : undefined
        }
      />
      <Group>
        {semester.events.map((event) => {
          const full = event.here >= event.needed;
          return (
            <Row
              key={event.id}
              size="base"
              title={event.name}
              meta={councilEventDay(event.starts_at, now)}
              trailing={
                <View style={styles.count}>
                  <Text style={styles.words}>{councilCount(event)}</Text>
                  <StatusSymbol
                    status={full ? "done" : "waiting"}
                    word={full ? WORDS.full : WORDS.short}
                  />
                </View>
              }
            />
          );
        })}
      </Group>
    </View>
  );
}

const styles = StyleSheet.create({
  count: { flexDirection: "row", alignItems: "center", gap: space[2] },
  words: {
    ...text("label"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
});
