import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { useRouter } from "expo-router";
import type Svg from "react-native-svg";
import { formatTimeOfDay } from "@repo/formatting";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilChapterStandingAt,
  councilCheckInOffered,
  councilCount,
  councilEventChapterGroups,
  councilEventDay,
  councilEventFacts,
  councilEventOver,
  councilEventTotal,
  councilEventWhen,
  councilPersonLine,
  councilSemester,
  councilShare,
  councilSheetRows,
  isCouncilOnly,
  type CouncilEventDetail,
  type CouncilEventPerson,
} from "@repo/hooks/council-events";
import { failureLine } from "@repo/hooks/error-copy";
import {
  councilEventIsGone,
  useCouncilEvent,
  useCouncilEventActions,
  useCouncilEventChapter,
  useCouncilEventLinks,
  useCouncilCalendarAccess,
} from "@repo/hooks/use-council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { SHELL_PLACE_NAMES } from "@repo/validation";
import { shareCsv } from "@/lib/chat/share-csv";
import { asRoute } from "@/lib/href";
import { shareCodePicture } from "@/lib/share-code-picture";
import { ConfirmDelete } from "../settings/roles-parts";
import {
  councilEventChapterPath,
  councilEventEditPath,
  SHELL_PATHS,
} from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellNav } from "../shell/use-shell-nav";
import { color, size, space, text } from "@repo/theme/phone";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { CodePicture } from "./code-picture";
import { CouncilCount, EventHead, Headline } from "./event-rows";
import { MemberMark } from "./recruitment-rows";
import { copyText } from "@repo/ui/phone/copy";

const tell = tellAs("council-event");

/** An event's screen while there is no event to show. */
function Waiting({ read }: { read: ReturnType<typeof useCouncilEvent> }) {
  let body: ReactNode;
  if (councilEventIsGone(read.error)) {
    body = <EmptyLine line={WORDS.gone} />;
  } else if (read.isError) {
    body = (
      <ErrorCard
        title={WORDS.eventCantLoad}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else {
    body = (
      <Skeleton label={WORDS.eventLoading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  }
  return <Screen bar={{ backTo: SHELL_PLACE_NAMES.calendar }}>{body}</Screen>;
}

/**
 * One event on a council's calendar, on the phone (#8909; board cv-2): when
 * and where, check-in with the ways to show its code, how many are here, and
 * each chapter's count. Web's `CouncilEventPane`.
 */
export function CouncilEventScreen({ eventId }: { eventId: string }) {
  const read = useCouncilEvent(eventId);
  if (!read.data) return <Waiting read={read} />;
  return <EventBody event={read.data} />;
}

function EventBody({ event }: { event: CouncilEventDetail }) {
  const nav = useShellNav();
  const router = useRouter();
  const now = useNowDate();
  const { manage, names } = useCouncilCalendarAccess(useShellAccess().access);
  const actions = useCouncilEventActions(event.id, tell);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);
  const over = councilEventOver(event, now) && !event.check_in_open;
  const councilOnly = isCouncilOnly(event);
  const total = councilEventTotal(event);

  const download = () =>
    actions.download(async (people) => {
      const shared = await shareCsv(
        councilSheetRows(people, event),
        `${event.name} ${WORDS.exportFile}`,
        event.name,
      );
      if (!shared) tell(WORDS.downloadFailed, "failed");
    });
  const remove = () => {
    setRemoving(true);
    actions.remove().then(
      () =>
        router.canGoBack()
          ? router.back()
          : router.replace(asRoute(SHELL_PATHS.councilCalendar)),
      (error: unknown) => {
        setRemoving(false);
        setDeleting(false);
        errorToast({
          line: failureLine(error, WORDS.deleteFailed),
          track: "council event: delete failed",
        });
      },
    );
  };
  const downloads: MenuEntry[] =
    names && event.people > 0
      ? [
          {
            label: WORDS.download,
            icon: "download",
            disabled: actions.downloading || undefined,
            onSelect: download,
          },
        ]
      : [];
  const more: MenuEntry[] = manage
    ? [
        {
          label: WORDS.edit,
          icon: "edit",
          onSelect: () => nav(councilEventEditPath(event.id)),
        },
        ...downloads,
        "separator",
        {
          label: WORDS.delete,
          icon: "delete",
          danger: true,
          onSelect: () => setDeleting(true),
        },
      ]
    : downloads;

  return (
    <Screen
      bar={{ backTo: SHELL_PLACE_NAMES.calendar }}

      refreshable
      header={<Header title={event.name} more={more} />}
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        <EventHead
          when={
            over
              ? councilEventDay(event.starts_at, now)
              : councilEventWhen(event.starts_at, now)
          }
          facts={councilEventFacts(event)}
        />
        {manage && !councilOnly && councilCheckInOffered(event, now) ? (
          <CheckIn event={event} actions={actions} />
        ) : null}
        {event.description?.trim() ? (
          <Text selectable style={[styles.words, styles.inset]}>
            {event.description.trim()}
          </Text>
        ) : null}
        {!councilOnly && (!over || event.check_in_used) ? (
          <Headline
            words={
              over
                ? WORDS.came(event.people.toLocaleString())
                : WORDS.hereCount(councilCount(total))
            }
            share={!over && total.needed > 0 ? councilShare(total) : null}
          />
        ) : null}
        {councilEventChapterGroups(event, now).map((group) => (
          <View key={group.key}>
            <SectionHeader title={group.title} count={group.chapters.length} />
            <Group>
              {group.chapters.map((chapter) => (
                <Row
                  key={chapter.id}
                  size="base"
                  lead={<MemberMark chapter={chapter} />}
                  title={chapter.name}
                  track="council event: chapter"
                  trailing={
                    <CouncilCount
                      count={chapter}
                      standing={councilChapterStandingAt(chapter, event, now)}
                    />
                  }
                  onOpen={
                    names
                      ? () => nav(councilEventChapterPath(event.id, chapter.id))
                      : undefined
                  }
                />
              ))}
            </Group>
          </View>
        ))}
      </View>
      <ConfirmDelete
        open={deleting}
        onClose={() => setDeleting(false)}
        words={{
          title: WORDS.deleteTitle(event.name),
          body: event.people > 0 ? WORDS.deleteUsedLine : WORDS.deleteLine,
          action: WORDS.delete,
        }}
        pending={removing}
        track="council event: delete"
        onConfirm={remove}
      />
    </Screen>
  );
}

/** Check-in's switch, and the code: full screen, as a link, as a picture. */
function CheckIn({
  event,
  actions,
}: {
  event: CouncilEventDetail;
  actions: ReturnType<typeof useCouncilEventActions>;
}) {
  const links = useCouncilEventLinks(event.id, true);
  const drawing = useRef<Svg | null>(null);
  const open = actions.checkInAsked ?? event.check_in_open;
  const screen = links.data?.screen;
  const picture = links.data?.picture;
  return (
    <View>
      <Group>
        <Row
          size="base"
          title={open ? WORDS.checkInOpen : WORDS.checkInClosed}
          trailing={
            <Switch
              checked={open}
              label={WORDS.checkIn}
              track="Council check-in"
              onCheckedChange={actions.setCheckIn}
            />
          }
        />
        {screen ? (
          <Row
            size="base"
            lead={<Symbol name="expandPane" tint={color.textMuted} />}
            title={WORDS.showCodeShort}
            onOpen={() =>
              void WebBrowser.openBrowserAsync(screen).catch(() =>
                tell(WORDS.codeNotOpened, "failed"),
              )
            }
          />
        ) : null}
        {screen ? (
          <Row
            size="base"
            lead={<Symbol name="link" tint={color.textMuted} />}
            title={WORDS.copyLink}
            trailing={<Text style={styles.aside}>{WORDS.forSlide}</Text>}
            onOpen={() =>
              copyText(
                screen,
                WORDS.linkCopied,
                "council event: code link",
                WORDS.linkNotCopied,
              )
            }
          />
        ) : null}
        {picture ? (
          <Row
            size="base"
            lead={<Symbol name="photo" tint={color.textMuted} />}
            title={WORDS.sharePicture}
            trailing={<Text style={styles.aside}>{WORDS.noInternet}</Text>}
            onOpen={() => {
              if (!drawing.current) return;
              void shareCodePicture(drawing.current, event.name).then(
                (shared) => {
                  if (!shared) tell(WORDS.pictureFailed, "failed");
                },
              );
            }}
          />
        ) : null}
      </Group>
      {links.isError ? (
        <GroupNote tone="bad">{WORDS.linksFailed}</GroupNote>
      ) : null}
      {picture ? <CodePicture value={picture} drawnRef={drawing} /> : null}
    </View>
  );
}

/**
 * One chapter at the event (board cv-3), web's `CouncilEventChapterPane`:
 * who is here and when they came, then how it has done this semester.
 */
export function CouncilEventChapterScreen({
  eventId,
  chapterId,
}: {
  eventId: string;
  chapterId: string;
}) {
  const read = useCouncilEvent(eventId);
  const chapter = read.data?.chapters.find((each) => each.id === chapterId);
  if (!read.data) return <Waiting read={read} />;
  if (!chapter) {
    return (
      <Screen bar={{ backTo: read.data.name }}>
        <EmptyLine line={WORDS.chapterGone} />
      </Screen>
    );
  }
  return <ChapterBody event={read.data} chapter={chapter} />;
}

function ChapterBody({
  event,
  chapter,
}: {
  event: CouncilEventDetail;
  chapter: CouncilEventDetail["chapters"][number];
}) {
  const now = useNowDate();
  const read = useCouncilEventChapter(event, chapter.id);
  const actions = useCouncilEventActions(event.id, tell);
  const [removing, setRemoving] = useState<CouncilEventPerson | null>(null);
  const [pending, setPending] = useState(false);
  const over = councilEventOver(event, now) && !event.check_in_open;
  const standing = councilChapterStandingAt(chapter, event, now);
  const semester = read.data ? councilSemester(read.data) : null;
  const remove = () => {
    if (!removing) return;
    setPending(true);
    actions
      .removeName(removing.id)
      .catch((error: unknown) =>
        errorToast({
          line: failureLine(error, WORDS.removeFailed),
          track: "council event: remove name failed",
        }),
      )
      .finally(() => {
        setPending(false);
        setRemoving(null);
      });
  };

  let body: ReactNode;
  if (read.data) {
    body = (
      <>
        {read.data.people.length === 0 ? (
          <EmptyLine line={over ? WORDS.nobodyCame : WORDS.nobodyYet} />
        ) : (
          <Group>
            {read.data.people.map((person) => (
              <Row
                key={person.id}
                size="base"
                lead={<Face size="small" name={person.name} />}
                title={person.name}
                meta={councilPersonLine(person) ?? undefined}
                track="council event: person"
                menu={
                  person.typed
                    ? [
                        {
                          label: WORDS.removeName,
                          icon: "close",
                          danger: true,
                          onSelect: () => setRemoving(person),
                        },
                      ]
                    : undefined
                }
                more={person.typed}
                trailing={
                  <Text style={styles.aside}>
                    {[
                      ...(person.typed ? [WORDS.typed] : []),
                      formatTimeOfDay(person.checked_in_at),
                    ].join(" · ")}
                  </Text>
                }
              />
            ))}
          </Group>
        )}
        {semester ? (
          <View>
            <SectionHeader
              title={WORDS.semester}
              count={WORDS.semesterFull(semester.full, semester.events.length)}
            />
            <Group>
              {semester.events.map((each) => (
                <Row
                  key={each.id}
                  size="base"
                  title={each.name}
                  meta={councilEventDay(each.starts_at, now)}
                  trailing={
                    <CouncilCount
                      count={each}
                      standing={each.here >= each.needed ? "full" : "short"}
                    />
                  }
                />
              ))}
            </Group>
          </View>
        ) : null}
      </>
    );
  } else if (read.isError) {
    body = (
      <ErrorCard
        title={WORDS.chapterCantLoad}
        error={read.error}
        retrying={read.isFetching}
        onRetry={() => void read.refetch()}
      />
    );
  } else {
    body = (
      <Skeleton label={WORDS.eventLoading}>
        <SkeletonRow lead="person" />
        <SkeletonRow lead="person" />
      </Skeleton>
    );
  }

  return (
    <Screen
      bar={{ backTo: event.name }}

      refreshable
      header={<Header title={chapter.name} />}
    >
      <View style={styles.body}>
        {over && !event.check_in_used ? null : (
          <Headline
            words={
              over
                ? WORDS.came(councilCount(chapter))
                : WORDS.hereCount(councilCount(chapter))
            }
            share={standing === "open" ? councilShare(chapter) : null}
          />
        )}
        {body}
      </View>
      <ConfirmDelete
        open={removing !== null}
        onClose={() => setRemoving(null)}
        words={{
          title: WORDS.removeNameTitle(removing?.name ?? ""),
          action: WORDS.remove,
        }}
        pending={pending}
        track="council event: remove name"
        onConfirm={remove}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  words: { ...text("body"), color: color.text },
  aside: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
