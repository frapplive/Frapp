import { useEffect, useRef, useState } from "react";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useCouncilChapterSteps, type CouncilChapterRow } from "@repo/hooks";
import {
  COUNCIL_CHAPTER_WORDS as WORDS,
  useCouncilChapterPage,
  useCouncilChaptersAccess,
  type CouncilChapterPage,
  type CouncilChaptersAccess,
} from "@repo/hooks/council-chapter-page";
import type { ChapterOfficerRow } from "@repo/hooks/council-officers";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import { opacity, size, space } from "@repo/theme/phone";
import {
  COUNCIL_CHAPTERS_COPY as COPY,
  COUNCIL_OFFICERS_WORDS,
  firstNameOf,
  moreLabel,
} from "@repo/validation";
import type { BarAsks } from "@repo/ui/phone/bar-asks";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Face } from "@repo/ui/phone/face";
import { Group } from "@repo/ui/phone/group";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import { useThingMenu } from "@repo/ui/phone/menu";
import { Person } from "@repo/ui/phone/person";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { pressTag } from "@repo/ui/phone/press-name";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import {
  Skeleton,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { TASK_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { SHELL_PATHS } from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { asRoute } from "@/lib/href";
import { reachPerson } from "../ui/reach-person";
import { Screen } from "../ui/screen";
import { ChapterSemester } from "./chapter-semester";
import { ChapterStepDialog } from "./chapter-steps";
import { emailMenu } from "./council-officers";

const tell = tellAs("chapter-screen: line");

/**
 * One chapter of a council's (#9148), pushed from its Chapters: web's
 * `apps/web/frapp/council/chapter-record.tsx` on the same reads. The answer to
 * one still waiting, or Email officers, is in the bar.
 */
export function CouncilChapterScreen({ chapterId }: { chapterId: string }) {
  const { access, chapter } = useShellAccess();
  const who = useCouncilChaptersAccess(access, chapter?.id);
  const page = useCouncilChapterPage(chapterId, who);
  // A step that took it off the list leaves nothing here to come back to.
  const [ended, setEnded] = useState(false);
  const steps = useCouncilChapterSteps({
    held: who.held,
    tell,
    onEnded: () => setEnded(true),
  });
  const router = useRouter();
  useEffect(() => {
    if (!ended) return;
    if (router.canGoBack()) router.back();
    else router.replace(asRoute(SHELL_PATHS.councilChapters));
  }, [ended, router]);
  const { row } = page;

  let body;
  if (who.isCouncil && !who.view.read) {
    body = <EmptyLine line={COPY.noAccess} />;
  } else if (page.failed) {
    body = <ErrorCard {...page.failed} />;
  } else if (page.gone) {
    body = <EmptyLine line={WORDS.gone} />;
  } else if (!row || page.coming) {
    body = (
      <Skeleton label={WORDS.loading}>
        <View style={styles.sections}>
          <SkeletonTicket next />
          <View>
            <SkeletonHeading />
            <Group>
              <SkeletonRow size="base" lead="none" meta />
              <SkeletonRow size="base" lead="none" meta />
              <SkeletonRow size="base" lead="none" meta />
            </Group>
          </View>
        </View>
      </Skeleton>
    );
  } else {
    const { recruitment, semester } = page.failures;
    body = (
      <View style={styles.sections}>
        <OnTop page={page} row={row} who={who} steps={steps} />
        {recruitment ? <ErrorCard {...recruitment} /> : null}
        <Officers page={page} />
        {page.semester ? <ChapterSemester detail={page.semester} /> : null}
        {semester ? <ErrorCard {...semester} /> : null}
      </View>
    );
  }
  return (
    <Screen
      bar={{
        backTo: COPY.title,
        ...(row && !page.coming ? answers(page, row, steps) : undefined),
      }}
      refreshable
    >
      {body}
      <ChapterStepDialog steps={steps} />
    </Screen>
  );
}

type Steps = ReturnType<typeof useCouncilChapterSteps>;

/** What to do about it: write to its officers, or answer what waits. */
function answers(
  { emailAll }: CouncilChapterPage,
  row: CouncilChapterRow,
  steps: Steps,
): BarAsks {
  const pending = steps.busy(row);
  if (row.link.status !== "proposed") {
    return {
      main: emailAll
        ? {
            label: WORDS.email,
            symbol: "email",
            track: "Email a chapter's officers",
            onPress: () => reachPerson(emailAll),
          }
        : null,
    };
  }
  if (row.link.proposed_by_side === "council") {
    return {
      options: [
        {
          label: COPY.cancelInvite,
          symbol: "close",
          pending,
          onPress: () => steps.ask(row, "cancel"),
        },
      ],
    };
  }
  return {
    main: {
      label: COPY.accept,
      symbol: "check",
      pending,
      onPress: () => steps.accept(row),
    },
    options: [
      {
        label: COPY.decline,
        symbol: "close",
        pending,
        onPress: () => steps.ask(row, "decline"),
      },
    ],
  };
}

function OnTop({
  page,
  row,
  who,
  steps,
}: {
  page: CouncilChapterPage;
  row: CouncilChapterRow;
  who: CouncilChaptersAccess;
  steps: Steps;
}) {
  const { chapter, link } = row;
  useTopName(chapter.name, TASK_NAME_AWAY);
  const entries =
    link.status === "proposed" ? [] : steps.menu(row, who.canManage);
  return (
    <AtInset>
      <Plate
        color={chapter.color}
        name={chapter.name}
        over={page.standing}
        lead={
          <ChapterMark {...markOf(chapter)} size="bare" on={chapter.color} />
        }
        end={
          entries.length > 0 ? (
            <HeaderMenu label={moreLabel(chapter.name)} entries={entries} />
          ) : undefined
        }
      >
        {page.facts.map((fact) => (
          <PlateRow key={fact.label} {...fact} />
        ))}
      </Plate>
    </AtInset>
  );
}

/** Its officers in a line to be swiped along, then the jobs with no one. */
function Officers({ page }: { page: CouncilChapterPage }) {
  const { officers, failures } = page;
  if (failures.officers) return <ErrorCard {...failures.officers} />;
  if (!officers) return null;
  const { people, gaps } = officers;
  return (
    <>
      {people.length > 0 ? (
        <View>
          <SectionHeader
            title={COUNCIL_OFFICERS_WORDS.officers}
            count={people.length}
          />
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            accessibilityRole="list"
            accessibilityLabel={COUNCIL_OFFICERS_WORDS.officers}
            contentContainerStyle={styles.strip}
          >
            {people.map((person) => (
              <Officer key={person.userId} person={person} />
            ))}
          </ScrollView>
        </View>
      ) : null}
      {gaps.length > 0 ? (
        <View>
          <SectionHeader title={COUNCIL_OFFICERS_WORDS.noOne} />
          <Group>
            {gaps.map(({ line, jobs }) => (
              <Row key={line} emphasis="read" title={line} meta={jobs} wrap />
            ))}
          </Group>
        </View>
      ) : null}
    </>
  );
}

/** One of them. A press offers their email, where they share it. */
function Officer({ person }: { person: ChapterOfficerRow }) {
  const { name, jobs, email, shared } = person;
  const paint = useMemberAvatarPaint();
  const box = useRef<View>(null);
  const thing = useThingMenu(shared ? emailMenu(email) : undefined, {
    label: name,
    box,
  });
  const drawn = (
    <Person
      face={<Face size="strip" name={name} tint={paint(person.userId, null)} />}
      name={firstNameOf(name) ?? name}
      line={jobs}
      note={shared ? undefined : email}
    />
  );
  const label = [name, jobs, email].join(", ");
  if (!shared) {
    return (
      <View accessible accessibilityLabel={label}>
        {drawn}
      </View>
    );
  }
  return (
    <>
      <Pressable
        ref={box}
        {...pressTag("Officer of a council's chapter")}
        accessibilityRole="button"
        accessibilityLabel={label}
        {...thing.actions}
        onPress={thing.open}
        onLongPress={thing.onLongPress}
        style={({ pressed }) => (pressed || thing.isOpen) && styles.pressed}
      >
        {drawn}
      </Pressable>
      {thing.node}
    </>
  );
}

const styles = StyleSheet.create({
  sections: { gap: space[5] },
  strip: {
    flexDirection: "row",
    gap: space[2],
    paddingTop: space[1],
    paddingHorizontal: size.screenInset,
  },
  pressed: { opacity: opacity.pressed },
});
