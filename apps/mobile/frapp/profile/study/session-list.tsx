import { StyleSheet, Text } from "react-native";
import {
  PROFILE_RECORDS_WORDS,
  STUDY_ROWS_SHOWN,
  studyLine,
} from "@repo/hooks/profile-records";
import type { StudySessionModel } from "@repo/hooks/study/session";
import { color, text } from "../../theme";
import { Group, Row } from "../../ui/row";
import { EmptyLine } from "../../ui/states";
import { StatusSymbol } from "../../ui/status-symbol";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * Your recent sessions under the start line (R15Profile, "Hours, with study
 * beside service"): a zone, the day, and how long. Each row is `studyLine`
 * from `@repo/hooks/profile-records`, the rule web's Study list draws too:
 * study has no approval, so a row carries no symbol unless the session
 * credited nothing, and that one wears the grey dash with its word ("Ended
 * early") and why on a tap. A session closed in the background keeps its
 * points and carries none. The newest `STUDY_ROWS_SHOWN`, on both apps.
 */
export function SessionList({
  history,
  zoneNames,
}: {
  history: readonly StudySessionModel[];
  zoneNames: ReadonlyMap<string, string>;
}) {
  const words = usePointWords();
  if (history.length === 0) {
    return (
      <Group>
        <EmptyLine line={PROFILE_RECORDS_WORDS.noStudy} />
      </Group>
    );
  }
  return (
    <Group>
      {history.slice(0, STUDY_ROWS_SHOWN).map((session) => {
        const line = studyLine(
          session,
          (session.geofenceId && zoneNames.get(session.geofenceId)) || null,
          new Date(),
          words,
        );
        return (
          <Row
            key={line.id}
            title={line.title}
            meta={line.meta || undefined}
            label={line.spoken}
            trailing={
              <>
                <Text
                  style={line.noCredit ? styles.durationOff : styles.duration}
                >
                  {line.duration}
                </Text>
                {line.noCredit ? (
                  <StatusSymbol
                    status="excused"
                    word={line.noCredit.word}
                    detail={line.noCredit.detail}
                  />
                ) : null}
              </>
            }
          />
        );
      })}
    </Group>
  );
}

const styles = StyleSheet.create({
  duration: { ...text("label"), color: color.text },
  durationOff: { ...text("label"), color: color.textMuted },
});
