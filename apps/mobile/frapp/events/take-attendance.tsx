import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  STUDY_MARKING_WORDS,
  studyMarkingGroups,
  studyMarkingLine,
  studyMarkMenu,
  studyStanding,
  type StudyMarking,
} from "@repo/hooks/study-marking";
import {
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
  type TakeAttendanceFilter,
  type TakeAttendanceMark,
  type TakeAttendancePage,
  type TakeAttendancePerson,
} from "@repo/hooks/take-attendance-page";
import {
  takeAttendanceFilters,
  takeAttendanceMarkAllLabel,
  takeAttendanceMarkOptions,
  useTakeAttendanceFind,
} from "@repo/hooks/take-attendance-view";
import { settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Face } from "@repo/ui/phone/face";
import { SearchField } from "@repo/ui/phone/field";
import { Menu, useMenu } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { LinkButton } from "@repo/ui/phone/link-button";
import { Choice } from "@repo/ui/phone/segments";
import { ViewWord, ViewWordComing } from "@repo/ui/phone/view-word";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";

const tell = tellAs("take-attendance: line");

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/**
 * Attendance marking on the phone, inside the event's People tab (3A7,
 * #7006; merged into People by Paul, 2026-12-14: "merge Take attendance
 * with People"), web's `AttendanceMarking`
 * (`apps/web/frapp/events/take-attendance.tsx`) with its words in its
 * order: the tally, Find a name or number, Everyone | Unmarked with Mark
 * all N here, then one list in fraternal order (#6529), each row led by its
 * place. A tap marks that row in place. At an event that counts study hours
 * (#8758) the rows are `StudyMarkList`'s: one press, Here, and the hours it
 * gave. What it says, and in which order
 * (the chapter's fraternal order, #6526), is `useTakeAttendancePage`
 * (`@repo/hooks/take-attendance-page`), which web reads too.
 */
export function AttendanceMarking({ eventId }: { eventId: string }) {
  const page = useTakeAttendancePage(eventId, tell);
  return (
    <View style={styles.body}>
      <TakeAttendanceBody page={page} />
    </View>
  );
}

function TakeAttendanceBody({ page }: { page: TakeAttendancePage }) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={TAKE_ATTENDANCE_WORDS.loading}>
          <View style={styles.body}>
            <View style={styles.inset}>
              <SkeletonWords size="label" />
            </View>
            <View style={styles.inset}>
              <SkeletonControl />
            </View>
            <View>
              <View style={[styles.inset, styles.filters]}>
                <ViewWordComing />
              </View>
              <Group>
                <SkeletonRow size="compact" />
                <SkeletonRow size="compact" width="short" />
                <SkeletonRow size="compact" />
                <SkeletonRow size="compact" width="long" />
                <SkeletonRow size="compact" />
                <SkeletonRow size="compact" width="short" />
              </Group>
            </View>
          </View>
        </Skeleton>
      );
    case "gone":
      return <EmptyLine line={EVENT_PAGE_WORDS.gone} />;
    case "closed":
      // Not theirs to take, or not open yet: the event's page has it all.
      return <EmptyLine line={TAKE_ATTENDANCE_WORDS.closed[page.reason]} />;
    case "error":
      return (
        <ErrorCard
          title={TAKE_ATTENDANCE_WORDS.cantLoad}
          error={page.error}
          retrying={page.retrying}
          onRetry={page.retry}
        />
      );
    default:
      return <RollCall page={page} />;
  }
}

/**
 * The tally, Find a name or number, then Everyone | Unmarked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 * Study hours have no tally and no Mark all: a mark there gives hours, so
 * each is its own press, and Here is the switch's other side (#8758).
 */
function RollCall({ page }: { page: Ready }) {
  const { list, study } = page;
  const { query, setQuery, found } = useTakeAttendanceFind(list);
  const filters = takeAttendanceFilters(list, study);
  const markAll = study ? null : takeAttendanceMarkAllLabel(list);
  const rows = (people: TakeAttendancePerson[]) =>
    study ? (
      <StudyMarkList people={people} page={page} study={study} />
    ) : (
      <MarkList people={people} page={page} />
    );
  return (
    <>
      {study ? null : (
        <View style={styles.inset}>
          <Text accessibilityLiveRegion="polite" style={styles.label}>
            {list.tally}
          </Text>
        </View>
      )}
      {list.total === 0 ? (
        <EmptyLine line={TAKE_ATTENDANCE_WORDS.nobody} />
      ) : (
        <>
          <View style={styles.inset}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={TAKE_ATTENDANCE_WORDS.find}
            />
          </View>
          {found ? (
            <View>
              <SectionHeader
                title={TAKE_ATTENDANCE_WORDS.matches(found.length, list.total)}
              />
              {found.length === 0 ? (
                <EmptyLine line={TAKE_ATTENDANCE_WORDS.noMatches} />
              ) : (
                rows(found)
              )}
            </View>
          ) : (
            <View>
              <View style={[styles.inset, styles.filters]}>
                <ViewWord<TakeAttendanceFilter>
                  label={TAKE_ATTENDANCE_WORDS.filter}
                  views={filters}
                  value={page.filter}
                  onChange={page.setFilter}
                  // Picked again, it lets rows marked under Unmarked
                  // leave it.
                  onAgain={() => page.setFilter(page.filter)}
                />
                {markAll ? (
                  <LinkButton
                    track="take-attendance: mark all"
                    label={markAll}
                    disabled={page.markingAll}
                    onPress={page.markAllHere}
                  />
                ) : null}
              </View>
              {page.shown.length === 0 ? (
                <EmptyLine
                  line={
                    study
                      ? STUDY_MARKING_WORDS.nobodyHere
                      : TAKE_ATTENDANCE_WORDS.allMarked
                  }
                />
              ) : study ? (
                <StudyGroups page={page} study={study} rows={rows} />
              ) : (
                rows(page.shown)
              )}
            </View>
          )}
        </>
      )}
    </>
  );
}

/**
 * Who owes hours first, under a heading that opens their week, then everyone
 * else; one list for a host who can't see who owes.
 */
function StudyGroups({
  page,
  study,
  rows,
}: {
  page: Ready;
  study: StudyMarking;
  rows: (people: TakeAttendancePerson[]) => ReactNode;
}) {
  const open = useShellNav();
  return (
    <View style={styles.groups}>
      {studyMarkingGroups(page.shown, study).map((group) => (
        <View key={group.key}>
          {group.title === null ? null : (
            <SectionHeader
              title={group.title}
              count={group.people.length}
              action={
                // The page opens on this week, so an older event has no link.
                group.key === "owe" && study.thisWeek ? (
                  <LinkButton
                    label={STUDY_MARKING_WORDS.seeWeek}
                    onPress={() =>
                      open(
                        settingsPageRoute(
                          { id: "points-and-hours" },
                          { view: "study-hours" },
                        ),
                      )
                    }
                  />
                ) : undefined
              }
            />
          )}
          {rows(group.people)}
        </View>
      ))}
    </View>
  );
}

/** The rows, in the list's order; each leads with its place when numbered. */
function MarkList({
  people,
  page,
}: {
  people: TakeAttendancePerson[];
  page: Ready;
}) {
  return (
    <Group>
      {people.map((person) => (
        <MarkRow
          key={person.userId}
          person={person}
          page={page}
          numbered={page.list.numbered}
        />
      ))}
    </Group>
  );
}

/** The rows at a study session, each with Here or the hours it gave. */
function StudyMarkList({
  people,
  page,
  study,
}: {
  people: TakeAttendancePerson[];
  page: Ready;
  study: StudyMarking;
}) {
  return (
    <Group>
      {people.map((person) => (
        <PersonRow
          key={person.userId}
          person={person}
          line={studyMarkingLine(person, study)?.text}
          numbered={page.list.numbered}
          trailing={<StudyMark person={person} page={page} study={study} />}
          // What they owe and "Counted absent" read whole.
          wrap
        />
      ))}
    </Group>
  );
}

/**
 * One person's mark at a study session: Here, which gives the whole session,
 * then what stands: the hours it gave, in green, or a mark that gave none. Its
 * menu changes how long, or clears it.
 */
function StudyMark({
  person,
  page,
  study,
}: {
  person: TakeAttendancePerson;
  page: Ready;
  study: StudyMarking;
}) {
  const menu = useMenu();
  const standing = studyStanding(person);
  if (standing === null) {
    // Someone the event no longer invites can't be given hours.
    return person.invited ? (
      <Button
        size="small"
        label={STUDY_MARKING_WORDS.here}
        says={STUDY_MARKING_WORDS.hereFor(person.fullName)}
        track="Study session: here"
        onPress={() => page.give(person.userId, study.minutes)}
      />
    ) : null;
  }
  const choices = studyMarkMenu(study, person);
  const spoken = STUDY_MARKING_WORDS.lengthFor(person.fullName, standing.text);
  return (
    <>
      <Button
        variant={standing.hours ? "quietOk" : "quiet"}
        size="small"
        label={standing.text}
        says={spoken}
        track="Study session: hours"
        opensMenu
        menuOpen={menu.at !== null}
        onPress={menu.openAt}
      />
      <Menu
        at={menu.at}
        onClose={menu.close}
        label={spoken}
        entries={[
          ...choices.map((choice) => ({
            label: choice.label,
            track: "Study session: change hours",
            icon: "hours" as const,
            checked: choice.checked,
            onSelect: () => page.give(person.userId, choice.minutes),
          })),
          ...(choices.length > 0 ? ["separator" as const] : []),
          {
            label: STUDY_MARKING_WORDS.notHere,
            icon: "absent",
            onSelect: () => page.give(person.userId, null),
          },
        ]}
      />
    </>
  );
}

/** A person: face, name, the quiet line, and Here · Late · Excused. */
function MarkRow({
  person,
  page,
  numbered,
}: {
  person: TakeAttendancePerson;
  page: Ready;
  numbered: boolean;
}) {
  return (
    <PersonRow
      person={person}
      line={person.line?.text}
      numbered={numbered}
      wrap
      trailing={
        <Choice<TakeAttendanceMark>
          track="take-attendance: mark of"
          size="small"
          label={TAKE_ATTENDANCE_WORDS.markOf(person.fullName)}
          options={takeAttendanceMarkOptions(person)}
          value={person.mark}
          onChange={(mark) => page.tap(person.userId, mark)}
          clearable
        />
      }
    />
  );
}

/** Their place when the list is numbered, face, name and quiet line. */
function PersonRow({
  person,
  line,
  numbered,
  trailing,
  wrap = false,
}: {
  person: TakeAttendancePerson;
  line: string | undefined;
  numbered: boolean;
  trailing: ReactNode;
  wrap?: boolean;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  const face = (
    <Face
      name={person.fullName}
      src={person.avatarUrl}
      tint={avatarTintFor(person.userId)}
      size="small"
    />
  );
  return (
    <Row
      size="compact"
      lead={
        numbered ? (
          <View style={styles.numbered}>
            <Text style={styles.place} importantForAccessibility="no">
              {person.place === null ? "" : String(person.place)}
            </Text>
            {face}
          </View>
        ) : (
          face
        )
      }
      title={person.name}
      meta={line}
      wrap={wrap}
      label={
        [
          person.name,
          person.place === null
            ? null
            : TAKE_ATTENDANCE_WORDS.place(person.place),
          line,
        ]
          .filter(Boolean)
          .join(", ") || undefined
      }
      trailing={trailing}
    />
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  label: { ...text("label"), color: color.textMuted },
  filters: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: space[3],
    paddingBottom: space[2],
  },
  groups: { gap: space[4] },
  numbered: { flexDirection: "row", alignItems: "center", gap: space[3] },
  place: {
    ...text("meta"),
    minWidth: size.faceSmall,
    textAlign: "right",
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
