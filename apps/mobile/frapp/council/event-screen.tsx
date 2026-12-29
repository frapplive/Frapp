import { useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type Svg from "react-native-svg";
import { formatTimeOfDay } from "@repo/formatting";
import { councilEventTicket } from "@repo/hooks/council-event-ticket";
import {
  COUNCIL_EVENT_WORDS as WORDS,
  councilChapterFigure,
  councilCheckInOffered,
  councilCount,
  councilEventChapterGroups,
  councilEventDone,
  councilPersonLine,
  councilShare,
  councilSheetRows,
  isCouncilOnly,
  type CouncilEventDetail,
  type CouncilEventPerson,
} from "@repo/hooks/council-events";
import { failureLine } from "@repo/hooks/error-copy";
import { useMemberAvatarPaint } from "@repo/hooks/member-avatar-paint";
import {
  councilEventIsGone,
  useCouncilEvent,
  useCouncilEventActions,
  useCouncilEventChapter,
  useCouncilEventLinks,
  useCouncilCalendarAccess,
} from "@repo/hooks/use-council-events";
import { useNowDate } from "@repo/hooks/use-now";
import { moreLabel, SHELL_PLACE_NAMES } from "@repo/validation";
import { shareCsv } from "@/lib/chat/share-csv";
import { asRoute } from "@/lib/href";
import { shareCodePicture } from "@/lib/share-code-picture";
import { ConfirmDelete } from "../settings/roles-parts";
import {
  councilEventChapterPath,
  councilEventEditPath,
  PLACE_PATHS,
} from "../shell/places";
import { useShellAccess } from "../shell/use-shell-access";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "@repo/theme/phone";
import { ChapterMark, markOf } from "@repo/ui/phone/chapter-mark";
import { ChapterTile, ChapterTiles } from "@repo/ui/phone/chapter-tile";
import { OpenedDay } from "@repo/ui/phone/day-ticket";
import { AtInset } from "@repo/ui/phone/edge";
import { EventTicket } from "@repo/ui/phone/event-ticket";
import { Face } from "@repo/ui/phone/face";
import { Header } from "../ui/header";
import { HeaderMenu } from "@repo/ui/phone/header-menu";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import {
  Skeleton,
  SkeletonClassCards,
  SkeletonHeading,
  SkeletonRow,
  SkeletonTicket,
} from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { errorToast, tellAs } from "@repo/ui/phone/toast";
import { TICKET_NAME_AWAY, useTopName } from "@repo/ui/phone/way-back";
import { ChapterSemester } from "./chapter-semester";
import { CodePicture } from "./code-picture";
import { Headline } from "./event-rows";
import { ShowCode } from "./show-code";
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
        <View style={styles.body}>
          <SkeletonTicket next />
          <View>
            <SkeletonHeading />
            <SkeletonClassCards over="page" />
          </View>
        </View>
      </Skeleton>
    );
  }
  return <Screen bar={{ backTo: SHELL_PLACE_NAMES.calendar }}>{body}</Screen>;
}

/**
 * One event on a council's calendar, on the phone (#8909, #9148): its ticket,
 * check-in with the ways to show its code, and a tile for each chapter that
 * lights once it has sent enough. Web's `CouncilEventPane`.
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
  const checksIn =
    manage && !isCouncilOnly(event) && councilCheckInOffered(event, now);
  const links = useCouncilEventLinks(event.id, checksIn);
  const { screen, picture } = links.data ?? {};
  const drawing = useRef<Svg | null>(null);
  const [showing, setShowing] = useState(false);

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
          : router.replace(asRoute(PLACE_PATHS.calendar)),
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
  const codes: MenuEntry[] = checksIn
    ? [
        {
          label: WORDS.copyLink,
          icon: "link",
          hint: WORDS.forSlide,
          disabled: !screen,
          onSelect: () => {
            if (!screen) return;
            copyText(
              screen,
              WORDS.linkCopied,
              "council event: code link",
              WORDS.linkNotCopied,
            );
          },
        },
        {
          label: WORDS.sharePicture,
          icon: "photo",
          hint: WORDS.noInternet,
          disabled: !picture,
          onSelect: () => {
            if (!drawing.current) return;
            void shareCodePicture(drawing.current, event.name).then(
              (shared) => {
                if (!shared) tell(WORDS.pictureFailed, "failed");
              },
            );
          },
        },
      ]
    : [];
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
        ...codes,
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
      bar={{
        backTo: SHELL_PLACE_NAMES.calendar,
        main:
          checksIn && event.check_in_open
            ? {
                label: WORDS.showCodeShort,
                symbol: "qrCode",
                onPress: () => setShowing(true),
              }
            : null,
      }}
      refreshable
    >
      <View style={styles.body}>
        <ReadOnlyRow />
        <EventHead event={event} now={now} more={more} />
        {checksIn ? (
          <View>
            <Group>
              <CheckInRow event={event} actions={actions} />
            </Group>
            {links.isError ? (
              <GroupNote tone="bad">{WORDS.linksFailed}</GroupNote>
            ) : null}
          </View>
        ) : null}
        {councilEventChapterGroups(event, now).map((group) => (
          <View key={group.key}>
            <SectionHeader title={group.title} count={group.chapters.length} />
            <ChapterTiles>
              {group.chapters.map((chapter) => (
                <ChapterTile
                  key={chapter.id}
                  chapter={chapter}
                  count={councilCount(chapter)}
                  share={councilShare(chapter)}
                  track="council event: chapter"
                  onOpen={
                    names
                      ? () => nav(councilEventChapterPath(event.id, chapter.id))
                      : undefined
                  }
                />
              ))}
            </ChapterTiles>
          </View>
        ))}
        {picture ? <CodePicture value={picture} drawnRef={drawing} /> : null}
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
      {showing ? (
        <ShowCode
          event={event}
          links={links}
          onClose={() => setShowing(false)}
        />
      ) : null}
    </Screen>
  );
}

/** The event as its ticket, opened, with its ⋯ on it. */
function EventHead({
  event,
  now,
  more,
}: {
  event: CouncilEventDetail;
  now: Date;
  more: readonly MenuEntry[];
}) {
  useTopName(event.name, TICKET_NAME_AWAY);
  const { over, ticket } = councilEventTicket(event, now);
  const menu =
    more.length > 0 ? (
      <HeaderMenu
        // An opened day's end is dark, where a ticket's is bright.
        surface={over ? "card" : "paper"}
        label={moreLabel(event.name)}
        entries={more}
      />
    ) : null;
  return (
    <AtInset>
      {over ? (
        <OpenedDay {...ticket} name={event.name} menu={menu} />
      ) : (
        <EventTicket {...ticket} name={event.name} menu={menu} />
      )}
    </AtInset>
  );
}

function CheckInRow({
  event,
  actions,
}: {
  event: CouncilEventDetail;
  actions: ReturnType<typeof useCouncilEventActions>;
}) {
  const open = actions.checkInAsked ?? event.check_in_open;
  return (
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
  const paint = useMemberAvatarPaint();
  const figure = councilChapterFigure(chapter, event, now);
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
          <EmptyLine
            line={
              councilEventDone(event, now) ? WORDS.nobodyCame : WORDS.nobodyYet
            }
          />
        ) : (
          <Group>
            {read.data.people.map((person) => (
              <Row
                key={person.id}
                size="base"
                lead={
                  <Face
                    size="small"
                    name={person.name}
                    tint={paint(person.id, null)}
                  />
                }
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
        <ChapterSemester counted detail={read.data} />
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
      header={
        <Header
          title={chapter.name}
          lead={
            <View style={styles.mark}>
              <ChapterMark {...markOf(chapter)} size="wide" />
            </View>
          }
        />
      }
    >
      <View style={styles.body}>
        {figure ? <Headline {...figure} /> : null}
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
  // By the name's first line, which starts a little under the row's top.
  mark: { paddingTop: space[1] },
  aside: {
    ...text("meta"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
