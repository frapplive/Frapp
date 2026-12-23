import { StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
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
import { color, size, space, text } from "../theme";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonControl,
  SkeletonRow,
  SkeletonWords,
} from "../ui/states";
import { tellAs } from "../ui/toast";

const tell = tellAs("take-attendance: line");

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/**
 * Attendance marking on the phone, inside the event's People tab (3A7,
 * #7006; merged into People by Paul, 2026-12-14: "merge Take attendance
 * with People"), web's `AttendanceMarking`
 * (`apps/web/frapp/events/take-attendance.tsx`) with its words in its
 * order: the tally, Find a name or number, Everyone | Not marked with Mark
 * all N here, then one list in fraternal order (#6529), each row led by its
 * place. A tap marks that row in place. What it says, and in which order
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
                <SkeletonControl size="chip" />
                <SkeletonControl size="chip" />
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
        <View style={styles.inset}>
          <ErrorCard
            title={TAKE_ATTENDANCE_WORDS.cantLoad}
            error={page.error}
            retrying={page.retrying}
            onRetry={page.retry}
          />
        </View>
      );
    default:
      return <RollCall page={page} />;
  }
}

/**
 * The tally, Find a name or number, then Everyone | Not marked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 */
function RollCall({ page }: { page: Ready }) {
  const { list } = page;
  const { query, setQuery, found } = useTakeAttendanceFind(list);
  const filters = takeAttendanceFilters(list);
  const markAll = takeAttendanceMarkAllLabel(list);
  return (
    <>
      <View style={styles.inset}>
        <Text accessibilityLiveRegion="polite" style={styles.label}>
          {list.tally}
        </Text>
      </View>
      {list.total === 0 ? (
        <EmptyLine line={TAKE_ATTENDANCE_WORDS.nobody} />
      ) : (
        <>
          <View style={styles.inset}>
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder={TAKE_ATTENDANCE_WORDS.find}
              size="base"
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
                <MarkList people={found} page={page} />
              )}
            </View>
          ) : (
            <View>
              <View style={[styles.inset, styles.filters]}>
                <Choice<TakeAttendanceFilter>
                  label={TAKE_ATTENDANCE_WORDS.filter}
                  options={filters}
                  value={page.filter}
                  onChange={page.setFilter}
                  // A tap on the held filter picks it again, which lets
                  // rows marked under Not marked leave it.
                  clearable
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
                <EmptyLine line={TAKE_ATTENDANCE_WORDS.allMarked} />
              ) : (
                <MarkList people={page.shown} page={page} />
              )}
            </View>
          )}
        </>
      )}
    </>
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
  const { avatarTintFor } = useMemberDisplayNames();
  const options = takeAttendanceMarkOptions(person);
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
      meta={person.line?.text}
      label={
        [
          person.name,
          person.place === null
            ? null
            : TAKE_ATTENDANCE_WORDS.place(person.place),
          person.line?.text,
        ]
          .filter(Boolean)
          .join(", ") || undefined
      }
      trailing={
        <Choice<TakeAttendanceMark>
          track="take-attendance: mark of"
          label={TAKE_ATTENDANCE_WORDS.markOf(person.fullName)}
          options={options}
          value={person.mark}
          onChange={(mark) => page.tap(person.userId, mark)}
          clearable
        />
      }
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
  numbered: { flexDirection: "row", alignItems: "center", gap: space[3] },
  place: {
    ...text("meta"),
    minWidth: size.faceSmall,
    textAlign: "right",
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
