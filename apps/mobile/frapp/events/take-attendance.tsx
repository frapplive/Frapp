import { useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
  type TakeAttendanceFilter,
  type TakeAttendanceMark,
  type TakeAttendancePage,
  type TakeAttendancePerson,
} from "@repo/hooks/take-attendance-page";
import { color, size, space, text } from "../theme";
import { Button } from "../ui/button";
import { Face } from "../ui/face";
import { SearchField } from "../ui/field";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { Choice } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { toast } from "../ui/toast";

type Ready = Extract<TakeAttendancePage, { status: "ready" }>;

/** Here holds green, Late amber, Excused the plain grey (R3Phones). */
const MARK_TONES = {
  PRESENT: "ok",
  LATE: "warn",
  EXCUSED: "plain",
} as const;

/**
 * Take / Edit attendance on the phone (3A7, #7006; R3Phones' fourth phone,
 * "Taking attendance"), web's `TakeAttendance`
 * (`apps/web/frapp/events/take-attendance.tsx`) with its words in its
 * order: the head and tally, Find a name or number, Everyone | Not marked
 * with Mark all N here, then one list in fraternal order (#6529), each row
 * led by its place. Pushed over the event at `/x/attendance?id=<id>`
 * (`attendancePath`); Done goes back to it. What it says, and in which
 * order (the chapter's fraternal order, #6526), is `useTakeAttendancePage`
 * (`@repo/hooks/take-attendance-page`), which web reads too.
 *
 * Someone who doesn't take the event's attendance, or arrives before
 * check-in opens, is told why, with the way back to the event.
 */
export function TakeAttendanceScreen({ eventId }: { eventId: string }) {
  const router = useRouter();
  const page = useTakeAttendancePage(eventId, (line) => toast({ line }));
  const ready = page.status === "ready" ? page : null;
  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={ready?.event.name}
          thing={ready?.title ?? TAKE_ATTENDANCE_WORDS.take}
          action={
            <Button
              variant="main"
              size="base"
              label={TAKE_ATTENDANCE_WORDS.done}
              onPress={() => router.back()}
            />
          }
        />
      }
    >
      <View style={styles.body}>
        <TakeAttendanceBody page={page} />
      </View>
    </Screen>
  );
}

function TakeAttendanceBody({ page }: { page: TakeAttendancePage }) {
  switch (page.status) {
    case "loading":
      return (
        <Skeleton label={TAKE_ATTENDANCE_WORDS.loading}>
          <SkeletonLine />
          <SkeletonLine />
          <SkeletonRow />
          <SkeletonRow />
          <SkeletonRow />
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
 * The head, Find a name or number, then Everyone | Not marked with Mark all
 * N here, and the one list (or what was found). Rows never move on a mark.
 */
function RollCall({ page }: { page: Ready }) {
  const [query, setQuery] = useState("");
  const { list } = page;
  const found = findTakeAttendanceNames(list, query);
  const filters = [
    {
      value: "everyone",
      label: TAKE_ATTENDANCE_WORDS.everyone,
      count: list.total,
    },
    {
      value: "not_marked",
      label: TAKE_ATTENDANCE_WORDS.notMarked,
      count: list.notMarked,
    },
  ] as const;
  return (
    <>
      <View style={[styles.inset, styles.head]}>
        <Text style={styles.label}>{page.title}</Text>
        <Text accessibilityRole="header" style={styles.name}>
          {page.event.name}
        </Text>
        {page.when ? <Text style={styles.when}>{page.when}</Text> : null}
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
                {list.markAllIds.length > 0 ? (
                  <LinkButton
                    label={TAKE_ATTENDANCE_WORDS.markAll(
                      list.markAllIds.length,
                    )}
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
  const options = TAKE_ATTENDANCE_MARKS.map((mark) => ({
    value: mark,
    label: TAKE_ATTENDANCE_WORDS.marks[mark],
    tone: MARK_TONES[mark],
    // Someone the event no longer invites keeps only the clear.
    disabled: !person.invited && person.mark !== mark,
  }));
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
  head: { gap: space[1] },
  label: { ...text("label"), color: color.textMuted },
  name: { ...text("display"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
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
