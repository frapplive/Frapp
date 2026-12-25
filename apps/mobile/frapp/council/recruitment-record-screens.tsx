import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_RECRUITMENT_WORDS as WORDS,
  councilCandidateName,
  councilChapterStats,
  councilFormName,
  councilFormWhen,
  councilLegalName,
  councilPicked,
  councilSignedUpLine,
  type CouncilCandidate,
} from "@repo/hooks/council-recruitment";
import { useGoneAfterRecheck } from "@repo/hooks/gone-after-recheck";
import { useCouncilCandidatePhone } from "@repo/hooks/use-council-recruitment";
import { useCouncilRecruitmentSeason } from "@repo/hooks/use-council-recruitment-page";
import { councilCandidatePath } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { CopyButton } from "../ui/copy-button";
import { Face } from "../ui/face";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { errorToast } from "../ui/toast";
import { useDrawnRows } from "./drawn-rows";
import {
  CandidateRows,
  FormMark,
  MemberMark,
  Stats,
  type ChaptersById,
} from "./recruitment-rows";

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
    body = (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="none" size="compact" />
      </Skeleton>
    );
  }
  return (
    <Screen header={<Header lead="back" backTo={WORDS.title} />}>{body}</Screen>
  );
}

/**
 * One candidate on the phone (board rp-3), web's `CandidatePane` as a pushed
 * screen: every form they filled out and where from, the chapters they
 * picked, how to reach them, and the chapter they joined.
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
  const name = councilCandidateName(candidate);
  return (
    // Pushed from the list or from a chapter, so the arrow just says Back.
    <Screen header={<Header lead="back" thing={name} />}>
      <View style={styles.body}>
        <Who
          lead={<Face size="large" name={name} />}
          name={name}
          meta={councilSignedUpLine(candidate)}
        />
        <Facts
          candidate={candidate}
          chapters={page.chapters}
          canReveal={page.canReveal}
        />
      </View>
    </Screen>
  );
}

function Facts({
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
  const chapterList = (ids: readonly string[]) =>
    ids.map((id) => (
      <View key={id} style={styles.marked}>
        <MemberMark chapter={chapters.get(id)} />
        <Text style={[styles.value, styles.fill]}>
          {chapters.get(id)?.name ?? WORDS.formerChapter}
        </Text>
      </View>
    ));
  return (
    <View style={styles.facts}>
      <Fact label={WORDS.forms} first>
        {candidate.forms.length > 0 ? (
          candidate.forms.map((form) => (
            <View key={form.chapter_id ?? "council"} style={styles.marked}>
              <FormMark form={form} chapters={chapters} />
              <View style={styles.fill}>
                <Text style={styles.value}>
                  {councilFormName(form, chapters)}
                </Text>
                <Text style={styles.quiet}>{councilFormWhen(form)}</Text>
              </View>
            </View>
          ))
        ) : (
          <Text style={styles.none}>{WORDS.noForm}</Text>
        )}
      </Fact>
      <Fact label={WORDS.chapters}>
        {candidate.chapter_ids.length > 0 ? (
          chapterList(candidate.chapter_ids)
        ) : (
          <Text style={styles.none}>{WORDS.nonePicked}</Text>
        )}
      </Fact>
      <Fact label={WORDS.email}>
        <View style={styles.marked}>
          <Text style={[styles.value, styles.shrink]}>
            {/* May wrap after the @, so a long address never splits a word. */}
            {candidate.school_email.replace("@", "@\u200b")}
          </Text>
          <CopyButton
            value={candidate.school_email}
            label={WORDS.copyEmail}
            failed={WORDS.copyFailed}
          />
        </View>
      </Fact>
      {canReveal ? (
        <Fact label={WORDS.phone}>
          {candidate.has_phone ? (
            <Phone candidate={candidate} />
          ) : (
            <Text style={styles.none}>{WORDS.noPhone}</Text>
          )}
        </Fact>
      ) : null}
      {legal ? (
        <Fact label={WORDS.legalName}>
          <Text style={styles.value}>{legal}</Text>
        </Fact>
      ) : null}
      <Fact label={WORDS.classYear}>
        <Text style={candidate.class_year ? styles.value : styles.none}>
          {candidate.class_year ?? WORDS.noneGiven}
        </Text>
      </Fact>
      <Fact label={WORDS.joined}>
        {candidate.joined_chapter_ids.length > 0 ? (
          chapterList(candidate.joined_chapter_ids)
        ) : (
          <Text style={styles.none}>{WORDS.notYet}</Text>
        )}
      </Fact>
    </View>
  );
}

/** The number, once asked for: every look is logged by the API. */
function Phone({ candidate }: { candidate: CouncilCandidate }) {
  const reveal = useCouncilCandidatePhone(candidate.id, (line) =>
    errorToast({ line, track: "council-recruitment: phone failed" }),
  );
  return reveal.phone ? (
    <Text style={styles.value} selectable>
      {reveal.phone}
    </Text>
  ) : (
    <View style={styles.marked}>
      <Button
        size="small"
        track="Show phone"
        label={WORDS.show}
        accessibilityLabel={WORDS.showPhone(councilCandidateName(candidate))}
        pending={reveal.pending}
        onPress={reveal.show}
      />
    </View>
  );
}

/**
 * One chapter on the phone (board rp-5), web's `ChapterPane` as a pushed
 * screen: how many picked it, got a bid and joined, then who they are.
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
      refreshable
      onScroll={(at) => rows.grow(at, picked.length)}
      header={<Header lead="back" backTo={WORDS.title} thing={chapter.name} />}
    >
      <View style={styles.body}>
        <Who lead={<MemberMark chapter={chapter} />} name={chapter.name} />
        <Stats stats={councilChapterStats(chapter, page.ended)} />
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

function Who({
  lead,
  name,
  meta,
}: {
  lead: ReactNode;
  name: string;
  meta?: string;
}) {
  return (
    <View style={styles.who}>
      {lead}
      <View style={styles.fill}>
        <Text style={styles.name} numberOfLines={2} accessibilityRole="header">
          {name}
        </Text>
        {meta ? <Text style={styles.quiet}>{meta}</Text> : null}
      </View>
    </View>
  );
}

function Fact({
  label,
  first = false,
  children,
}: {
  label: string;
  first?: boolean;
  children: ReactNode;
}) {
  return (
    <View style={[styles.fact, !first && styles.ruled]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.values}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  who: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[3],
    paddingHorizontal: size.screenInset,
  },
  name: { ...text("title"), color: color.text },
  quiet: { ...text("meta"), color: color.textMuted },
  fill: { flex: 1, minWidth: 0 },
  shrink: { flexShrink: 1 },
  facts: {
    marginHorizontal: size.screenInset,
    borderRadius: radius.group,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  fact: {
    flexDirection: "row",
    gap: space[3],
    paddingHorizontal: space[3],
    paddingVertical: space[3],
  },
  ruled: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: color.line,
  },
  label: { ...text("label"), width: size.timeColumn, color: color.textMuted },
  values: { flex: 1, minWidth: 0, gap: space[2] },
  marked: { flexDirection: "row", alignItems: "center", gap: space[2] },
  value: { ...text("label"), color: color.text },
  none: { ...text("label"), color: color.textMuted },
});
