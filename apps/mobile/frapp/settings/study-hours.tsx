import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  SETTINGS_WINDOW_WORDS,
  useMemberDisplayNames,
  usePermissionList,
  useViewerUserId,
} from "@repo/hooks";
import { featurePage } from "@repo/hooks/settings-feature-page";
import {
  canManageStudyHours,
  owedWords,
  STUDY_HOURS_WORDS as WORDS,
  type StudyOwedRow,
  type StudyPersonWeek,
  type StudyProgress,
  type StudyRow,
  type StudyTotalRow,
} from "@repo/hooks/study-hours";
import {
  useStudyHoursPage,
  useStudyPersonPage,
  useTakeOffStudy,
  useTakeOffStudyList,
  type StudyHoursFormFor,
  type StudyHoursPageView,
} from "@repo/hooks/study-hours-page";
import { usePaidWriteHold } from "../chat/chapter-modules";
import { useMessageMember } from "../directory/message-member";
import { TakeOffStudyDialog } from "../profile/take-off-study";
import { eventPath, settingsPageRoute } from "../shell/places";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { IconButton } from "@repo/ui/phone/icon-button";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { tellAs } from "@repo/ui/phone/toast";
import { ViewWord } from "@repo/ui/phone/view-word";
import { StudyHoursSheet } from "./study-hours-form";

/**
 * Settings › Chapter › Points and hours › Study hours on the phone (#8758),
 * for whoever holds "Manage study hours": who owes hours, a week at a time,
 * and everyone's semester; a person's row opens their hours week by week.
 * Web's `apps/web/frapp/settings/study-hours.tsx` in its words; both draw
 * `useStudyHoursPage` and `useStudyPersonPage` (`@repo/hooks`).
 */

const PAGE = featurePage("points-and-hours");

const tell = tellAs("study-hours: line");

/**
 * `&view=study-hours`: the list, or one person's hours (`&item=`), in the
 * past semester whose list opened them (`&semester=`).
 */
export function StudyHoursScreen({
  item,
  semester,
}: {
  item?: string;
  semester?: string;
}) {
  const manages = canManageStudyHours(usePermissionList());
  if (!manages) {
    return (
      <Screen
        bar={{ backTo: PAGE.title }}
        header={<Header title={WORDS.title} picture="punchClock" />}
      >
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      </Screen>
    );
  }
  return item ? (
    <StudyPersonScreen userId={item} semester={semester ?? null} />
  ) : (
    <StudyListScreen />
  );
}

// ── Who owes hours, and everyone ────────────────────────────────────────

function StudyListScreen() {
  const page = useStudyHoursPage();
  const open = useShellNav();
  const { hold, chatOnly } = usePaidWriteHold();
  const [form, setForm] = useState<StudyHoursFormFor | null>(null);
  const openPerson = (userId: string) =>
    open(
      settingsPageRoute(PAGE, {
        view: "study-hours",
        item: userId,
        semester: page.past ?? undefined,
      }),
    );
  const add = () => setForm("new");
  return (
    <Screen
      bar={{
        backTo: PAGE.title,
        main: chatOnly
          ? null
          : { label: WORDS.add, symbol: "plus", unmet: hold, onPress: add },
      }}
      refreshable
      header={
        <Header
          title={WORDS.title}
          picture="punchClock"
          view={
            <ViewWord<StudyHoursPageView>
              label={WORDS.views}
              value={page.view}
              onChange={page.setView}
              views={[
                {
                  value: "owe",
                  label: WORDS.owe,
                  count: page.week.rows?.total,
                },
                {
                  value: "everyone",
                  label: WORDS.everyone,
                  count: page.semester.totals?.rows.length,
                },
              ]}
            />
          }
        />
      }
    >
      <View style={styles.page}>
        {page.view === "owe" ? (
          <OwedWeek
            week={page.week}
            onAdd={add}
            onChange={setForm}
            onOpen={openPerson}
          />
        ) : (
          <Semester semester={page.semester} onOpen={openPerson} />
        )}
      </View>
      {form ? (
        <StudyHoursSheet about={form} onClose={() => setForm(null)} />
      ) : null}
    </Screen>
  );
}

/** What the arrows step through: "This week", "Fall 2026". */
function Stepper({
  of,
  label,
  onPrevious,
  onNext,
}: {
  of: "week" | "semester";
  label: string;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const names = of === "week" ? WORDS.weeks : WORDS.semesters;
  return (
    <View style={styles.stepper}>
      <IconButton
        symbol="back"
        label={names.previous}
        track={`Study hours: previous ${of}`}
        disabled={!onPrevious}
        onPress={() => onPrevious?.()}
      />
      <Text
        accessibilityRole="header"
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        style={styles.stepped}
      >
        {label}
      </Text>
      <IconButton
        symbol="open"
        label={names.next}
        track={`Study hours: next ${of}`}
        disabled={!onNext}
        onPress={() => onNext?.()}
      />
    </View>
  );
}

type Reading = {
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  refetch: () => unknown;
};

/** What a list says while its read is out, or when it failed. */
function ReadState({ query }: { query: Reading }) {
  return query.isError ? (
    <ErrorCard
      title={WORDS.failed}
      error={query.error}
      onRetry={() => void query.refetch()}
      retrying={query.isFetching}
    />
  ) : (
    <Skeleton label={WORDS.loading}>
      <SkeletonRow />
      <SkeletonRow />
      <SkeletonRow />
    </Skeleton>
  );
}

function OwedWeek({
  week,
  onAdd,
  onChange,
  onOpen,
}: {
  week: ReturnType<typeof useStudyHoursPage>["week"];
  onAdd: () => void;
  onChange: (about: StudyHoursFormFor) => void;
  onOpen: (userId: string) => void;
}) {
  const off = useTakeOffStudyList({ tell });
  const messaging = useMessageMember(useViewerUserId());
  const { hold, chatOnly } = usePaidWriteHold();
  const { rows } = week;
  const menuFor = (row: StudyOwedRow): MenuEntry[] => [
    ...(messaging.canMessage(row.userId)
      ? [
          {
            label: WORDS.message,
            icon: "message" as const,
            onSelect: () => messaging.message(row),
          },
        ]
      : []),
    // An earlier week is a record: only this week's list can be changed.
    ...(week.current
      ? [
          {
            label: WORDS.change,
            icon: "edit" as const,
            disabled: hold !== null,
            onSelect: () => onChange(row),
          },
          "separator" as const,
          {
            label: WORDS.offList,
            icon: "removeMember" as const,
            danger: true,
            disabled: hold !== null,
            onSelect: () => off.ask(row),
          },
        ]
      : []),
  ];
  const group = (title: string, people: StudyOwedRow[]) =>
    people.length > 0 ? (
      <View>
        <SectionHeader title={title} count={people.length} />
        <Group>
          {people.map((row) => (
            <OwedRow
              key={row.userId}
              row={row}
              menu={menuFor(row)}
              onOpen={() => onOpen(row.userId)}
            />
          ))}
        </Group>
      </View>
    ) : null;
  return (
    <>
      <Stepper
        of="week"
        label={week.label}
        onPrevious={week.previous}
        onNext={week.next ?? undefined}
      />
      {rows === null ? (
        <ReadState query={week.query} />
      ) : rows.total === 0 ? (
        week.current ? (
          <Group>
            <EmptyPlace
              place="owedHours"
              onAdd={chatOnly ? undefined : onAdd}
              unmet={hold}
            />
          </Group>
        ) : (
          <EmptyLine line={WORDS.nobodyOwed} />
        )
      ) : (
        <>
          {group(WORDS.short, rows.short)}
          {group(WORDS.done, rows.done)}
        </>
      )}
      <Dialog
        open={off.asked !== null}
        track="Take off the study hours list?"
        title={WORDS.offListTitle(off.asked?.name ?? "")}
        line={WORDS.offListLine}
        onClose={off.close}
        actions={
          <>
            <Button label={WORDS.cancel} onPress={off.close} />
            <Button
              variant="danger"
              label={WORDS.takeOff}
              pending={off.pending}
              onPress={off.confirm}
            />
          </>
        }
      />
    </>
  );
}

function PersonFace({
  userId,
  name,
  avatarUrl,
  size: step,
}: {
  userId: string;
  name: string;
  avatarUrl: string | null;
  size: "base" | "small";
}) {
  const { avatarTintFor } = useMemberDisplayNames();
  return (
    <Face
      name={name}
      src={avatarUrl}
      tint={avatarTintFor(userId)}
      size={step}
    />
  );
}

/** "1.8 of 3 hours", what they have done in the stronger ink. */
function Progress({ progress }: { progress: StudyProgress }) {
  return (
    <Text numberOfLines={1} style={styles.of}>
      <Text style={styles.figure}>{progress.figure}</Text> {progress.of}
    </Text>
  );
}

/** Someone who owes hours: how far along they are, and the "..." after it. */
function OwedRow({
  row,
  menu,
  onOpen,
}: {
  row: StudyOwedRow;
  menu: MenuEntry[];
  onOpen: () => void;
}) {
  return (
    <Row
      track="Study hours of member"
      lead={<PersonFace {...pick(row)} size="base" />}
      title={row.name}
      meta={row.under}
      label={[row.name, row.under, row.progress.spoken].join(", ")}
      // Who, and by when, read whole beside a wide figure.
      wrap
      trailing={
        <View style={styles.trailing}>
          <Progress progress={row.progress} />
          {row.progress.met ? <Symbol name="check" tint={color.ok} /> : null}
        </View>
      }
      menu={menu}
      more
      onOpen={onOpen}
    />
  );
}

const pick = (row: {
  userId: string;
  name: string;
  avatarUrl: string | null;
}) => ({ userId: row.userId, name: row.name, avatarUrl: row.avatarUrl });

function Semester({
  semester,
  onOpen,
}: {
  semester: ReturnType<typeof useStudyHoursPage>["semester"];
  onOpen: (userId: string) => void;
}) {
  const { totals, query, step } = semester;
  if (totals === null) return <ReadState query={query} />;
  const { previous, next } = totals;
  return (
    <>
      <View>
        <Stepper
          of="semester"
          label={totals.label}
          onPrevious={previous === undefined ? undefined : () => step(previous)}
          onNext={next === undefined ? undefined : () => step(next)}
        />
        <Text style={styles.totals}>{totals.line}</Text>
      </View>
      <View>
        {/* The columns' names: each row says its own aloud. */}
        <View
          style={styles.columns}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Text style={[styles.column, styles.columnName]}>
            {WORDS.columns.name}
          </Text>
          <Text style={[styles.column, styles.number]}>
            {WORDS.columns.sessions}
          </Text>
          <Text style={[styles.column, styles.number]}>
            {WORDS.columns.hours}
          </Text>
        </View>
        <Group>
          {totals.rows.map((row) => (
            <TotalRow
              key={row.userId}
              row={row}
              onOpen={() => onOpen(row.userId)}
            />
          ))}
        </Group>
      </View>
    </>
  );
}

function TotalRow({ row, onOpen }: { row: StudyTotalRow; onOpen: () => void }) {
  return (
    <Row
      size="compact"
      track="Study hours of member"
      lead={<PersonFace {...pick(row)} size="small" />}
      title={row.name}
      label={row.spoken}
      trailing={
        <View style={styles.numbers}>
          <Text style={[styles.sessions, styles.number]}>{row.sessions}</Text>
          <Text style={[styles.hours, styles.number]}>{row.hours}</Text>
        </View>
      }
      onOpen={onOpen}
    />
  );
}

// ── One person ──────────────────────────────────────────────────────────

function StudyPersonScreen({
  userId,
  semester,
}: {
  userId: string;
  semester: string | null;
}) {
  const { query, person, weeks, nothing } = useStudyPersonPage(
    userId,
    semester,
    {
      brief: true,
    },
  );
  const { hold } = usePaidWriteHold();
  const off = useTakeOffStudy({ tell });
  const [changing, setChanging] = useState(false);
  const name = person?.display_name ?? "";
  let body: ReactNode;
  if (!person) {
    body = <ReadState query={query} />;
  } else {
    body = (
      <View style={styles.page}>
        <Group>
          <Row
            size="base"
            lead={<Symbol name="hours" tint={color.textMuted} />}
            title={person.owed ? owedWords(person.owed) : WORDS.owesNothing}
            trailing={
              person.can_owe ? (
                <Button
                  size="small"
                  label={WORDS.changeShort}
                  says={WORDS.change}
                  unmet={hold}
                  onPress={() => setChanging(true)}
                />
              ) : undefined
            }
          />
        </Group>
        {weeks.length === 0 ? (
          <EmptyLine line={nothing} />
        ) : (
          weeks.map((week) => (
            <PersonWeek key={week.week} week={week} onTakeOff={off.ask} />
          ))
        )}
      </View>
    );
  }
  return (
    <Screen
      bar={{ backTo: WORDS.title }}
      refreshable
      header={<Header title={person ? name : undefined} />}
    >
      {body}
      <TakeOffStudyDialog off={off} />
      {changing && person ? (
        <StudyHoursSheet
          about={{ userId, name, owed: person.owed }}
          onClose={() => setChanging(false)}
        />
      ) : null}
    </Screen>
  );
}

/** A week of theirs: how far along they were, then each time they studied. */
function PersonWeek({
  week,
  onTakeOff,
}: {
  week: StudyPersonWeek;
  onTakeOff: (row: StudyRow) => void;
}) {
  return (
    <View>
      <SectionHeader
        title={week.label}
        action={
          week.progress ? (
            <Progress progress={week.progress} />
          ) : (
            <Text style={styles.of}>{week.length}</Text>
          )
        }
      />
      {week.rows.length === 0 ? (
        <EmptyLine line={WORDS.nothingYet} />
      ) : (
        <Group>
          {week.rows.map((row) => (
            <PersonRow key={row.id} row={row} onTakeOff={onTakeOff} />
          ))}
        </Group>
      )}
    </View>
  );
}

function PersonRow({
  row,
  onTakeOff,
}: {
  row: StudyRow;
  onTakeOff: (row: StudyRow) => void;
}) {
  const open = useShellNav();
  const { eventId } = row;
  // A host's mark is changed where it was made, at the event.
  const openEvent = eventId ? () => open(eventPath(eventId)) : undefined;
  const menu: MenuEntry[] = openEvent
    ? [{ label: WORDS.openSession, icon: "event", onSelect: openEvent }]
    : // Time that earned points under the old timer stays.
      row.removable
      ? [
          {
            label: WORDS.takeOffThese(row.length),
            track: WORDS.takeOff,
            icon: "delete",
            danger: true,
            onSelect: () => onTakeOff(row),
          },
        ]
      : [];
  return (
    <Row
      track="Study session"
      lead={
        <Symbol name={row.alone ? "hours" : "people"} tint={color.textMuted} />
      }
      title={row.title}
      meta={row.meta}
      label={row.spoken}
      wrap
      trailing={<Text style={styles.of}>{row.length}</Text>}
      onOpen={openEvent}
      menu={menu}
      more
    />
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: size.screenInset,
  },
  stepped: {
    ...text("body", "semibold"),
    color: color.text,
    flex: 1,
    textAlign: "center",
  },
  trailing: { flexDirection: "row", alignItems: "center", gap: space[2] },
  of: { ...text("label"), color: color.textMuted },
  figure: { ...text("label", "semibold"), color: color.text },
  totals: {
    ...text("meta"),
    color: color.textMuted,
    textAlign: "center",
  },
  columns: {
    flexDirection: "row",
    paddingHorizontal: size.screenInset + size.controlInset,
    paddingBottom: space[1],
  },
  column: { ...text("meta"), color: color.textMuted },
  columnName: { flex: 1 },
  numbers: { flexDirection: "row" },
  // The two columns' width, the same over the numbers as in the rows.
  number: {
    width: size.numberField,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
  sessions: { ...text("label"), color: color.textMuted },
  hours: { ...text("label", "semibold"), color: color.text },
});
