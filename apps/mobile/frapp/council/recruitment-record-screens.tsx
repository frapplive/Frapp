import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateHead,
  councilCandidateName,
  councilChapterFacts,
  councilFormName,
  councilFormWhen,
  councilLegalName,
  councilMarkedChapters,
  councilPicked,
  type CouncilCandidate,
  type CouncilChapterCounts,
} from "@repo/hooks/council-recruitment";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { useCouncilCandidatePhone } from "@repo/hooks/use-council-recruitment";
import { useCouncilRecruitmentSeason } from "@repo/hooks/use-council-recruitment-page";
import { councilCandidatePath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, space, text, useNarrowPhone } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { CopyButton } from "@repo/ui/phone/copy-button";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Fact } from "@repo/ui/phone/fact";
import { Group } from "@repo/ui/phone/group";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { OpenedProspect } from "@repo/ui/phone/prospect";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { SkeletonRecord } from "@repo/ui/phone/skeleton";
import { errorToast } from "@repo/ui/phone/toast";
import { TASK_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { reachPerson } from "../ui/reach-person";
import { Screen } from "../ui/screen";
import { useDrawnRows } from "./drawn-rows";
import { CandidateRows, type ChaptersById } from "./recruitment-rows";

/** What a record's screen says while it has no record to show. */
function Waiting({
  page,
  gone,
}: {
  page: ReturnType<typeof useCouncilRecruitmentSeason>;
  /** The line for a record the list no longer holds, or `null`. */
  gone: string | null;
}) {
  let body: ReactNode;
  if (page.known && !page.allowed) {
    body = <EmptyLine line={WORDS.noAccess} />;
  } else if (!page.data && page.list.isError) {
    body = (
      <ErrorCard
        title={WORDS.cantLoad}
        error={page.list.error}
        retrying={page.list.isFetching}
        onRetry={() => void page.list.refetch()}
      />
    );
  } else if (gone) {
    body = <EmptyLine line={gone} />;
  } else {
    body = <SkeletonRecord label={WORDS.loading} />;
  }
  return <Screen bar={{ backTo: WORDS.title }}>{body}</Screen>;
}

/**
 * One candidate on the phone, web's `CandidatePane` as a pushed screen: their
 * card, the chapters they picked and joined, and how to reach them.
 */
export function CouncilCandidateScreen({
  candidateId,
  season = null,
}: {
  candidateId: string;
  /** The season a link names, or `null` for the one the list shows. */
  season?: string | null;
}) {
  const page = useCouncilRecruitmentSeason(useShellAccess().access, season);
  const gone = useGoneAfterRecheck(candidateId, page.list, (read, id) =>
    read.candidates.some((c) => c.id === id),
  );
  const candidate = page.data?.candidates.find((c) => c.id === candidateId);
  if (!candidate)
    return <Waiting page={page} gone={gone ? WORDS.gone : null} />;
  return (
    // Pushed from the list or from a chapter, so the arrow just says Back.
    <Screen
      bar={{
        main: {
          label: WORDS.email,
          track: "Email candidate",
          symbol: "email",
          onPress: () => reachPerson(`mailto:${candidate.school_email}`),
        },
      }}
    >
      <View style={styles.body}>
        <CandidateOnTop candidate={candidate} />
        <Marked
          title={WORDS.picks}
          ids={candidate.chapter_ids}
          chapters={page.chapters}
          none={WORDS.nonePicked}
        />
        <Marked
          title={WORDS.joined}
          ids={candidate.joined_chapter_ids}
          chapters={page.chapters}
        />
        <Contact
          candidate={candidate}
          chapters={page.chapters}
          canReveal={page.canReveal}
        />
      </View>
    </Screen>
  );
}

function CandidateOnTop({ candidate }: { candidate: CouncilCandidate }) {
  const head = councilCandidateHead(candidate);
  const paint = useMemberAvatarPaint();
  const narrow = useNarrowPhone();
  useTopName(head.name, TASK_NAME_AWAY);
  return (
    <AtInset>
      <OpenedProspect
        {...head}
        tint={paint(candidate.id, null).text}
        narrow={narrow}
      />
    </AtInset>
  );
}

/** Chapters by name, two to a line. */
function Marked({
  title,
  ids,
  chapters,
  none,
}: {
  title: string;
  ids: readonly string[];
  chapters: ChaptersById;
  /** What it says with none. Without it, it isn't there. */
  none?: string;
}) {
  if (ids.length === 0 && !none) return null;
  const marked = councilMarkedChapters(ids, chapters);
  const lines = Array.from({ length: Math.ceil(marked.length / 2) }, (_, at) =>
    marked.slice(at * 2, at * 2 + 2),
  );
  return (
    <View>
      <SectionHeader title={title} count={ids.length || undefined} />
      {ids.length === 0 ? <EmptyLine line={none!} /> : null}
      <AtInset style={styles.lines}>
        {lines.map((line, at) => (
          <View key={at} style={styles.line}>
            {line.map((chapter) => (
              <View key={chapter.chapter_id} style={styles.tile}>
                <ChapterMark {...markOf(chapter)} size="wide" />
                <Text style={styles.name}>{chapter.name}</Text>
              </View>
            ))}
            {line.length === 1 ? <View style={styles.half} /> : null}
          </View>
        ))}
      </AtInset>
    </View>
  );
}

/** The forms they filled out, and how to reach them. */
function Contact({
  candidate,
  chapters,
  canReveal,
}: {
  candidate: CouncilCandidate;
  chapters: ChaptersById;
  /** May see a phone number (`council:recruitment_manage`). */
  canReveal: boolean;
}) {
  const legal = councilLegalName(candidate);
  return (
    <View>
      <SectionHeader title={WORDS.contact} />
      <Group>
        {candidate.forms.length === 0 ? (
          <Fact label={WORDS.form} value={WORDS.noForm} />
        ) : (
          candidate.forms.map((form) => (
            <Fact
              key={form.chapter_id ?? "council"}
              label={WORDS.form}
              control={
                <View style={styles.half}>
                  <Text style={styles.value}>
                    {councilFormName(form, chapters)}
                  </Text>
                  <Text style={styles.quiet}>{councilFormWhen(form)}</Text>
                </View>
              }
            />
          ))
        )}
        <Fact
          label={WORDS.email}
          value={candidate.school_email}
          selectable
          end={
            <CopyButton
              value={candidate.school_email}
              label={WORDS.copyEmail}
              failed={WORDS.copyFailed}
            />
          }
        />
        {canReveal ? <Phone candidate={candidate} /> : null}
        {legal ? <Fact label={WORDS.legalName} value={legal} /> : null}
      </Group>
    </View>
  );
}

/** The number, once asked for: every look is logged by the API. */
function Phone({ candidate }: { candidate: CouncilCandidate }) {
  const reveal = useCouncilCandidatePhone(candidate.id, (line) =>
    errorToast({ line, track: "council-recruitment: phone failed" }),
  );
  if (reveal.phone || !candidate.has_phone) {
    return (
      <Fact
        label={WORDS.phone}
        value={reveal.phone ?? WORDS.noPhone}
        selectable={reveal.phone !== null}
      />
    );
  }
  return (
    <Fact
      label={WORDS.phone}
      control={
        <Button
          size="small"
          track="Show phone"
          label={WORDS.show}
          says={WORDS.showPhone(councilCandidateName(candidate))}
          pending={reveal.pending}
          onPress={reveal.show}
        />
      }
    />
  );
}

/**
 * One chapter on the phone, web's `ChapterPane` as a pushed screen: how many
 * picked it, got a bid and joined, on its own color, then who they are.
 */
export function CouncilRecruitmentChapterScreen({
  chapterId,
  season = null,
}: {
  chapterId: string;
  /** The season a link names, or `null` for the one the list shows. */
  season?: string | null;
}) {
  const nav = useShellNav();
  const page = useCouncilRecruitmentSeason(useShellAccess().access, season);
  const rows = useDrawnRows(`council-recruitment:chapter:${chapterId}`);
  const gone = useGoneAfterRecheck(chapterId, page.list, (read, id) =>
    read.chapters.some((c) => c.chapter_id === id),
  );
  const chapter = page.chapters.get(chapterId);
  if (!chapter || !page.data) {
    return <Waiting page={page} gone={gone ? WORDS.chapterGone : null} />;
  }
  const picked = councilPicked(page.data.candidates, chapterId, page.ended);
  return (
    <Screen
      bar={{ backTo: WORDS.title }}
      refreshable
      onScroll={(at) => rows.grow(at, picked.length)}
    >
      <View style={styles.body}>
        <ChapterOnTop chapter={chapter} ended={page.ended} />
        {picked.length === 0 ? (
          <EmptyLine line={WORDS.nobodyPicked} />
        ) : (
          <CandidateRows
            candidates={picked.slice(0, rows.drawn)}
            chapters={page.chapters}
            of={chapterId}
            onOpen={(id) => nav(councilCandidatePath(id, season))}
          />
        )}
      </View>
    </Screen>
  );
}

function ChapterOnTop({
  chapter,
  ended,
}: {
  chapter: CouncilChapterCounts;
  ended: boolean;
}) {
  useTopName(chapter.name, TASK_NAME_AWAY);
  return (
    <AtInset>
      <Plate
        color={chapter.color}
        name={chapter.name}
        lead={
          <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
        }
      >
        {councilChapterFacts(chapter, ended).map((fact) => (
          <PlateRow key={fact.label} {...fact} />
        ))}
      </Plate>
    </AtInset>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  lines: { gap: space[2.5] },
  line: { flexDirection: "row", gap: space[2.5] },
  tile: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2.5],
    padding: space[2.5],
    borderRadius: radius.group,
    backgroundColor: color.raised,
  },
  half: { flex: 1, minWidth: 0 },
  name: { ...text("label"), flex: 1, color: color.text },
  value: { ...text("body"), color: color.text },
  quiet: { ...text("meta"), color: color.textMuted },
});
