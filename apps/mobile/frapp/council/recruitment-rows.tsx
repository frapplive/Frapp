import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useCurrentChapter } from "@repo/hooks";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilChapterLine,
  councilFormsLine,
  type CouncilCandidate,
  type CouncilCandidateForm,
  type CouncilChapterCounts,
  type CouncilStat,
} from "@repo/hooks/council-recruitment";
import type { KeptChapter } from "@repo/hooks/kept-shell";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { color, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Symbol } from "@repo/ui/phone/symbol";

export type ChaptersById = ReadonlyMap<string, CouncilChapterCounts>;

/** How many picked chapters a row shows before "+3". */
const MARKS_SHOWN = 2;

/** A member chapter's mark, on the neutral tile its Chapters screen draws. */
export function MemberMark({
  chapter,
}: {
  chapter: Pick<CouncilChapterCounts, "name" | "mark_text"> | undefined;
}) {
  return (
    <ChapterMark
      name={chapter?.name ?? WORDS.formerChapter}
      size="wide"
      tone="neutral"
      text={chapter?.mark_text}
    />
  );
}

/** Whose form it was: the council's own mark, or the chapter's. */
export function FormMark({
  form,
  chapters,
}: {
  form: Pick<CouncilCandidateForm, "chapter_id">;
  chapters: ChaptersById;
}) {
  const council = useCurrentChapter().data as KeptChapter | undefined;
  return form.chapter_id === null ? (
    <ChapterMark
      name={council?.name}
      branding={council?.branding}
      logoUrl={council?.logo_url}
      size="wide"
    />
  ) : (
    <MemberMark chapter={chapters.get(form.chapter_id)} />
  );
}

function Joined() {
  return (
    <View style={styles.joined}>
      <Symbol name="done" size="small" tint={color.ok} />
      <Text style={styles.words}>{WORDS.joined}</Text>
    </View>
  );
}

/** The page's numbers, each over its word (board rp-1). */
export function Stats({ stats }: { stats: readonly CouncilStat[] }) {
  return (
    <View style={styles.stats}>
      {stats.map((stat) => (
        <View
          key={stat.key}
          accessible
          accessibilityLabel={`${stat.value} ${stat.label}`}
        >
          <Text style={styles.number}>{stat.value.toLocaleString()}</Text>
          <Text style={styles.quiet}>{stat.label}</Text>
        </View>
      ))}
    </View>
  );
}

/**
 * Candidates as the phone lists them: the name, the forms they filled out,
 * and at the end the chapters they picked, or the one they joined. Inside a
 * chapter (`of`) the end only says who joined it.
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
  return (
    <Group>
      {candidates.map((candidate) => {
        const name = councilCandidateName(candidate);
        const line = councilFormsLine(candidate, chapters);
        const joined = candidate.joined_chapter_ids[0];
        const marks = joined ? [joined] : candidate.chapter_ids;
        const hidden = marks.length - MARKS_SHOWN;
        let end: ReactNode;
        if (of) {
          end = candidate.joined_chapter_ids.includes(of) ? <Joined /> : null;
        } else {
          end = (
            <View style={styles.marks}>
              {marks.slice(0, MARKS_SHOWN).map((id) => (
                <MemberMark key={id} chapter={chapters.get(id)} />
              ))}
              {hidden > 0 ? (
                <Text style={styles.quiet}>{`+${hidden}`}</Text>
              ) : null}
              {joined ? <Joined /> : null}
            </View>
          );
        }
        const picked = marks
          .map((id) => chapters.get(id)?.name ?? WORDS.formerChapter)
          .join(", ");
        return (
          <Row
            key={candidate.id}
            lead={<Face name={name} />}
            title={name}
            meta={line}
            label={[
              name,
              line,
              joined ? `${WORDS.joined}: ${picked}` : of ? null : picked,
            ]
              .filter(Boolean)
              .join(", ")}
            track="Open candidate"
            trailing={end}
            onOpen={() => onOpen(candidate.id)}
          />
        );
      })}
    </Group>
  );
}

/** The chapters, how many picked each, and how many joined (board rp-2). */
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
          lead={<MemberMark chapter={chapter} />}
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
  stats: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: size.screenInset,
  },
  number: {
    ...text("title"),
    color: color.text,
    fontVariant: ["tabular-nums"],
  },
  quiet: { ...text("meta"), color: color.textMuted },
  words: { ...text("label"), color: color.text },
  marks: { flexDirection: "row", alignItems: "center", gap: space[1] },
  joined: { flexDirection: "row", alignItems: "center", gap: space[1] },
});
