import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { minutesOpening } from "@repo/hooks";
import { useMeetingMinutes } from "@repo/hooks/event-minutes";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import { eventPageTabFromAddress } from "@repo/hooks/event-page-tabs";
import { minutesEditorHead } from "@repo/hooks/minutes-editor";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { LinkMeeting } from "../minutes/link-meeting";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesReadersChip } from "../minutes/minutes-readers";
import { minutesOpeningRoute } from "../resources/open-file";
import { changeSuggestionPath, meetingMinutesPartPath } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
import { useOpenedAgain } from "../ui/opened-again";
import { Screen } from "../ui/screen";
import { Tabs } from "../ui/segments";
import {
  EmptyLine,
  ErrorCard,
  Skeleton,
  SkeletonLine,
  SkeletonRow,
} from "../ui/states";
import { minutesTabPanels } from "./minutes-tabs";
import { SuggestedTaskCard } from "./suggested-task-card";
import { handSuggestionChange } from "./suggestion-change";

/**
 * Posted minutes with no event on their own screen (#7809), web's
 * `MeetingMinutesPage` (`apps/web/frapp/events/meeting-minutes-page.tsx`):
 * pushed at `/meeting?id=<minutes>` where `minutesOpening` sends them.
 * What an event's screen draws for its minutes, with nothing of an event:
 * the minutes' name and day, Link a meeting for an officer who can edit
 * them (#8302), who posted them, the suggested-task card,
 * and the Summary, Notes and Tasks tabs. People is left out, as on web:
 * with no event there is no attendance to show. A Notes row pushes its
 * part (`/minutes-part?meeting=`).
 *
 * Minutes that turn out to have an event, or to be a draft, go on to where
 * `minutesOpening` says, in this screen's place; minutes that are gone say
 * so.
 */
export function MeetingMinutesScreen({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const minutes = useMeetingMinutes(meetingId);
  const minutesMenu = useMinutesMenu({ view: "event" });
  const [tab, setTab] = useState<EventPageTab | null>(null);
  useOpenedAgain(() => setTab(null));

  const elsewhere = minutes.status === "elsewhere" ? minutes.meeting : null;
  useEffect(() => {
    if (!elsewhere) return;
    router.replace(
      asRoute(minutesOpeningRoute(minutesOpening(elsewhere.id, elsewhere))),
    );
  }, [router, elsewhere]);

  const posted = minutes.status === "posted" ? minutes : null;
  const head = posted ? minutesEditorHead(posted.meeting) : null;
  const parts = posted
    ? minutesMenu.entriesFor(posted.meeting, {})
    : { rows: [], last: [] };
  const more: MenuEntry[] | undefined = posted
    ? [
        ...parts.rows,
        // Delete minutes sits under a line, as on an event's ⋯ (#7897).
        ...(parts.last.length > 0 ? ["separator" as const, ...parts.last] : []),
      ]
    : undefined;

  const panels = posted
    ? minutesTabPanels({
        minutes: posted,
        people: null,
        onOpenPart: (part) =>
          router.push(asRoute(meetingMinutesPartPath(meetingId, part))),
      })
    : null;
  const tabs: readonly EventPageTab[] = panels?.tabs ?? [];

  return (
    <Screen
      refreshable
      header={
        <Header
          lead="back"
          thing={posted ? posted.title : undefined}
          more={more}
        />
      }
    >
      <View style={styles.body}>
        {posted && panels && head ? (
          <>
            <View style={[styles.inset, styles.head]}>
              <Text style={styles.subtitle}>{head.type}</Text>
              <Text accessibilityRole="header" style={styles.title}>
                {posted.meeting.event_name}
              </Text>
              {head.when ? <Text style={styles.when}>{head.when}</Text> : null}
              {posted.meeting.can_edit ? (
                <LinkMeeting
                  meeting={posted.meeting}
                  // Linking moved this screen on to the event's; Undo comes
                  // back to where minutes with no event open.
                  onUndone={() =>
                    router.replace(
                      asRoute(
                        minutesOpeningRoute(
                          minutesOpening(posted.meeting.id, {
                            ...posted.meeting,
                            event_id: null,
                          }),
                        ),
                      ),
                    )
                  }
                />
              ) : null}
              <Text style={styles.subtitle}>{posted.postedLine}</Text>
              <MinutesReadersChip meeting={posted.meeting} />
            </View>
            <SuggestedTaskCard
              meeting={posted.meeting}
              onChangeFirst={(change) => {
                handSuggestionChange(change);
                router.push(asRoute(changeSuggestionPath()));
              }}
            />
            {panels.entries.length === 1 ? (
              <>{panels.entries[0]?.content}</>
            ) : (
              <Tabs<EventPageTab>
                track="meeting-minutes: tabs label"
                label={MINUTES_PAGE_COPY.tabsLabel(posted.meeting.event_name)}
                value={eventPageTabFromAddress(tab, tabs)}
                onChange={setTab}
                tabs={panels.entries}
              />
            )}
          </>
        ) : minutes.status === "none" ? (
          <EmptyLine line={MINUTES_PAGE_COPY.gone} />
        ) : minutes.status === "error" ? (
          <View style={styles.inset}>
            <ErrorCard
              title={MINUTES_PAGE_COPY.cantLoad}
              error={minutes.error}
              retrying={minutes.retrying}
              onRetry={minutes.retry}
            />
          </View>
        ) : (
          <Skeleton label={MINUTES_PAGE_COPY.loading}>
            <SkeletonLine />
            <SkeletonLine />
            <SkeletonRow />
            <SkeletonRow />
          </Skeleton>
        )}
      </View>
      {minutesMenu.dialogs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1], alignItems: "flex-start" },
  title: { ...text("display"), color: color.text },
  when: { ...text("body", "semibold"), color: color.text },
  subtitle: { ...text("label"), color: color.textMuted },
});
