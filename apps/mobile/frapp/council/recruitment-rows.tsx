import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilChapterLine,
  councilClassLine,
  councilRowMarks,
  councilRowSaid,
  type CouncilCandidate,
  type CouncilChapterCounts,
  type CouncilDayGroup,
} from "@repo/hooks/council-recruitment";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { color, space, text } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { MarkRow } from "@repo/ui/phone/mark-row";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { StatusSymbol } from "@repo/ui/phone/word-mark";

export type ChaptersById = ReadonlyMap<string, CouncilChapterCounts>;

/** How many picked chapters a row shows before "+2". */
const MARKS_SHOWN = 3;

/** The candidates under the day they signed up. */
export function CandidateDays({
  groups,
  ...rows
}: {
  groups: readonly CouncilDayGroup[];
  chapters: ChaptersById;
  onOpen: (id: string) => void;
}) {
  return (
    <View style={styles.days}>
      {groups.map(({ title, count, candidates }) => (
        <View key={title}>
          {title ? <SectionHeader title={title} count={count} /> : null}
          <CandidateRows candidates={candidates} {...rows} />
        </View>
      ))}
    </View>
  );
}

/**
 * Candidates as the phone lists them: the name, their class, and at the end
 * the chapters they picked, or the one they joined. Inside a chapter (`of`)
 * the end only says who joined it.
 */
export function CandidateRows({
  candidates,
  chapters,
  of,
  onOpen,
}: {
  candidates: readonly CouncilCandidate[];
  chapters: ChaptersById;
  of?: string;
  onOpen: (id: string) => void;
}) {
  const paint = useMemberAvatarPaint();
  return (
    <Group>
      {candidates.map((candidate) => {
        const name = councilCandidateName(candidate);
        const { joined, marks } = councilRowMarks(candidate, chapters);
        const check = of ? candidate.joined_chapter_ids.includes(of) : joined;
        return (
          <Row
            key={candidate.id}
            lead={<Face name={name} tint={paint(candidate.id, null)} />}
            title={name}
            meta={councilClassLine(candidate) ?? undefined}
            label={councilRowSaid(candidate, chapters, of)}
            track="Open candidate"
            trailing={
              <View style={styles.end}>
                {of ? null : <MarkRow chapters={marks} shown={MARKS_SHOWN} />}
                {check ? (
                  <StatusSymbol status="done" word={WORDS.joined} />
                ) : null}
              </View>
            }
            onOpen={() => onOpen(candidate.id)}
          />
        );
      })}
    </Group>
  );
}

/** The chapters, how many picked each, and how many joined. */
export function ChapterRows({
  chapters,
  ended,
  onOpen,
}: {
  chapters: readonly CouncilChapterCounts[];
  ended: boolean;
  onOpen: (id: string) => void;
}) {
  return (
    <Group>
      {chapters.map((chapter) => (
        <Row
          key={chapter.chapter_id}
          lead={<ChapterMark {...markOf(chapter)} size="wide" />}
          title={chapter.name}
          meta={councilChapterLine(chapter, ended)}
          track="Open chapter"
          trailing={
            <Text style={chapter.invited ? styles.quiet : styles.words}>
              {chapter.invited
                ? WORDS.invited
                : WORDS.joinedCount(chapter.joined)}
            </Text>
          }
          onOpen={() => onOpen(chapter.chapter_id)}
        />
      ))}
    </Group>
  );
}

const styles = StyleSheet.create({
  days: { gap: space[4] },
  end: { flexDirection: "row", alignItems: "center", gap: space[1] },
  quiet: { ...text("meta"), color: color.textMuted },
  words: { ...text("label"), color: color.text },
});
