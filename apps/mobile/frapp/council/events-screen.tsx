import { StyleSheet, Text, View } from "react-native";
import {
  COUNCIL_EVENT_VIEWS as VIEWS,
  COUNCIL_EVENT_WORDS as WORDS,
  councilEventAsk,
  councilEventMonths,
  councilEventWhen,
  type CouncilEventView,
} from "@repo/hooks/council-events";
import { useKeptView } from "@repo/hooks/kept-view";
import {
  useCouncilCalendarAccess,
  useCouncilEvents,
} from "@repo/hooks/use-council-events";
import { useNowDate } from "@repo/hooks/use-now";
import {
  hasCouncilCalendar,
  SHELL_PLACE_NAMES,
  newThingLabel,
} from "@repo/validation";
import { councilEventPath, SHELL_PATHS } from "../shell/places";
import { ReadOnlyRow } from "../shell/read-only-row";
import { useShellAccess } from "../shell/use-shell-access";
import { useShellNav } from "../shell/use-shell-nav";
import { color, space, text } from "@repo/theme/phone";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Symbol } from "@repo/ui/phone/symbol";
import { ViewWord } from "@repo/ui/phone/view-word";
import { CouncilNotice } from "./council-notice";

/**
 * A council's Calendar on the phone (#8909), web's `/council-events`, pushed
 * from the council's page: its events by month, what is coming first.
 */
export function CouncilEventsScreen() {
  const nav = useShellNav();
  const { access } = useShellAccess();
  const allowed = hasCouncilCalendar(access);
  const { manage } = useCouncilCalendarAccess(access);
  const now = useNowDate();
  const [view, setView] = useKeptView<CouncilEventView>(
    "council-calendar:view",
    "upcoming",
  );
  const events = useCouncilEvents({ enabled: allowed });
  const months = councilEventMonths(events.data ?? [], view, now);

  let body;
  if (access.permissions !== undefined && !allowed) {
    body = <EmptyLine line={WORDS.noAccess} />;
  } else if (!events.data) {
    body = events.isError ? (
      <ErrorCard
        title={WORDS.cantLoad}
        error={events.error}
        retrying={events.isFetching}
        onRetry={() => void events.refetch()}
      />
    ) : (
      <Skeleton label={WORDS.loading}>
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
        <SkeletonRow lead="thing" />
      </Skeleton>
    );
  } else if (months.length === 0) {
    body =
      view === "past" ? (
        <EmptyPlace place="archive" />
      ) : (
        <EmptyPlace
          place="councilEvents"
          onAdd={manage ? () => nav(SHELL_PATHS.councilEventNew) : undefined}
        />
      );
  } else {
    body = months.map((month) => (
      <View key={month.key}>
        <SectionHeader title={month.title} />
        <Group>
          {month.events.map((event) => {
            const ask = councilEventAsk(event);
            return (
              <Row
                key={event.id}
                size="base"
                lead={<Symbol name="event" tint={color.textMuted} />}
                title={event.name}
                meta={councilEventWhen(event.starts_at, now)}
                track="council calendar: event"
                trailing={
                  ask ? <Text style={styles.ask}>{ask}</Text> : undefined
                }
                onOpen={() => nav(councilEventPath(event.id))}
              />
            );
          })}
        </Group>
      </View>
    ));
  }

  return (
    <Screen
      refreshable
      keep={`council-calendar:${view}`}
      bar={{
        main: manage
          ? {
              label: newThingLabel(WORDS.event),
              track: "New event",
              symbol: "event",
              onPress: () => nav(SHELL_PATHS.councilEventNew),
            }
          : null,
      }}
      header={
        <Header
          title={SHELL_PLACE_NAMES.calendar}
          view={
            allowed ? (
              <ViewWord
                label={WORDS.views}
                views={VIEWS}
                value={view}
                onChange={setView}
              />
            ) : undefined
          }
        />
      }
    >
      <CouncilNotice />
      <ReadOnlyRow />
      <View style={styles.body}>{body}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  ask: { ...text("label"), color: color.textMuted },
});
