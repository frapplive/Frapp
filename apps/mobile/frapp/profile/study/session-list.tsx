import { StyleSheet, Text } from "react-native";
import { formatMinutesRounded, formatWeekdayDay } from "@repo/formatting";
import {
  zeroAwardNote,
  type StudySessionModel,
} from "@repo/hooks/study/session";
import { color, text } from "../../theme";
import { Group, Row } from "../../ui/row";
import { EmptyLine } from "../../ui/states";
import { StatusSymbol } from "../../ui/status-symbol";
import { STUDY_WORDS } from "./study-words";

/** How many of the newest sessions the list shows, as today's screen does. */
const SHOWN = 10;

/**
 * Your recent sessions under the start line (R15Profile, "Hours, with study
 * beside service"): a zone, the day, and how long. Study has no approval, so
 * a row carries no symbol unless it credited nothing, and that one wears the
 * grey dash with its reason on a tap ("Ended early", no points). The
 * duration is the one format both apps give a study duration (#5579).
 */
export function SessionList({
  history,
  zoneNames,
}: {
  history: readonly StudySessionModel[];
  zoneNames: ReadonlyMap<string, string>;
}) {
  if (history.length === 0) {
    return (
      <Group>
        <EmptyLine line={STUDY_WORDS.noSessions} />
      </Group>
    );
  }
  return (
    <Group>
      {history.slice(0, SHOWN).map((row) => {
        const zoneName =
          (row.geofenceId && zoneNames.get(row.geofenceId)) ||
          STUDY_WORDS.untitled;
        const day = formatWeekdayDay(row.startTime) ?? undefined;
        const duration = formatMinutesRounded(row.totalForegroundMinutes);
        const note = zeroAwardNote(row.status);
        const [word, detail] = note ? splitNote(note) : [null, null];
        return (
          <Row
            key={row.id}
            title={zoneName}
            meta={day}
            label={[zoneName, day, duration, note].filter(Boolean).join(", ")}
            trailing={
              <>
                <Text style={note ? styles.durationOff : styles.duration}>
                  {duration}
                </Text>
                {word ? (
                  <StatusSymbol
                    status="excused"
                    word={word}
                    detail={detail ?? undefined}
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

/** "Ended early · no points" → "Ended early" and "No points". */
function splitNote(note: string): [string, string | null] {
  const [word, rest] = note.split(" · ");
  return [
    word ?? note,
    rest ? `${rest.charAt(0).toUpperCase()}${rest.slice(1)}` : null,
  ];
}

const styles = StyleSheet.create({
  duration: { ...text("label"), color: color.text },
  durationOff: { ...text("label"), color: color.textMuted },
});
