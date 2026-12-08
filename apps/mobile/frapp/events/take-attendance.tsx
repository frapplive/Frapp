import { useState, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useMemberDisplayNames } from "@repo/hooks";
import { EVENT_PAGE_WORDS } from "@repo/hooks/event-page";
import {
  findTakeAttendanceNames,
  TAKE_ATTENDANCE_MARKS,
  TAKE_ATTENDANCE_SHOWN,
  TAKE_ATTENDANCE_WORDS,
  useTakeAttendancePage,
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
 * order: the head and tally, Find a name, Not marked with Mark all N here,
 * then Marked. Pushed over the event at `/x/attendance?id=<id>`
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

function RollCall({ page }: { page: Ready }) {
  const [query, setQuery] = useState("");
  const found = findTakeAttendanceNames(page.groups, query);
  const { groups } = page;
  return (
    <>
      <View style={[styles.inset, styles.head]}>
        <Text style={styles.label}>{page.title}</Text>
        <Text accessibilityRole="header" style={styles.name}>
          {page.event.name}
        </Text>
        {page.when ? <Text style={styles.when}>{page.when}</Text> : null}
        <Text accessibilityLiveRegion="polite" style={styles.label}>
          {groups.tally}
        </Text>
      </View>
      {groups.total === 0 ? (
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
                title={TAKE_ATTENDANCE_WORDS.matches(found.length, groups.total)}
              />
              {found.length === 0 ? (
                <EmptyLine line={TAKE_ATTENDANCE_WORDS.noMatches} />
              ) : (
                <Group>
                  {found.map((person) => (
                    <MarkRow key={person.userId} person={person} page={page} />
                  ))}
                </Group>
              )}
            </View>
          ) : (
            <>
              <MarkGroup
                title={TAKE_ATTENDANCE_WORDS.notMarked}
                people={groups.notMarked}
                page={page}
                empty={TAKE_ATTENDANCE_WORDS.allMarked}
                action={
                  groups.markAllIds.length > 0 ? (
                    <LinkButton
                      label={TAKE_ATTENDANCE_WORDS.markAll(
                        groups.markAllIds.length,
                      )}
                      disabled={page.markingAll}
                      onPress={page.markAllHere}
                    />
                  ) : undefined
                }
              />
              <MarkGroup
                title={TAKE_ATTENDANCE_WORDS.marked}
                people={groups.marked}
                page={page}
                empty={TAKE_ATTENDANCE_WORDS.noneMarked}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function MarkGroup({
  title,
  people,
  page,
  empty,
  action,
}: {
  title: string;
  people: TakeAttendancePerson[];
  page: Ready;
  empty: string;
  action?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const shown = open ? people : people.slice(0, TAKE_ATTENDANCE_SHOWN);
  return (
    <View>
      <SectionHeader title={title} count={people.length} action={action} />
      {people.length === 0 ? (
        <EmptyLine line={empty} />
      ) : (
        <Group>
          {shown.map((person) => (
            <MarkRow key={person.userId} person={person} page={page} />
          ))}
        </Group>
      )}
      {people.length > TAKE_ATTENDANCE_SHOWN ? (
        <View style={styles.more}>
          <LinkButton
            label={
              open
                ? TAKE_ATTENDANCE_WORDS.showFewer
                : TAKE_ATTENDANCE_WORDS.showAll(people.length)
            }
            onPress={() => setOpen(!open)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** A person: face, name, the quiet line, and Here · Late · Excused. */
function MarkRow({
  person,
  page,
}: {
  person: TakeAttendancePerson;
  page: Ready;
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  const options = TAKE_ATTENDANCE_MARKS.map((mark) => ({
    value: mark,
    label: TAKE_ATTENDANCE_WORDS.marks[mark],
    tone: MARK_TONES[mark],
    // Someone the event no longer invites keeps only the clear.
    disabled: !person.invited && person.mark !== mark,
  }));
  return (
    <Row
      size="compact"
      lead={
        <Face
          name={person.fullName}
          src={person.avatarUrl}
          tint={avatarTintFor(person.userId)}
          size="small"
        />
      }
      title={person.name}
      meta={person.line?.text}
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
  more: { paddingHorizontal: size.screenInset, paddingTop: space[2] },
});
