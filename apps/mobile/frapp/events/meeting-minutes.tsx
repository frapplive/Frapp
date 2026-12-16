import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { stageMinutes, stagedMinutesOf } from "@repo/chat-core/staged-minutes";
import { minutesOpening, useViewerUserId } from "@repo/hooks";
import { useMeetingMinutes } from "@repo/hooks/event-minutes";
import type { EventPageTab } from "@repo/hooks/event-page-tabs";
import { eventPageTabFromAddress } from "@repo/hooks/event-page-tabs";
import { MINUTES_CARD_WORDS, MINUTES_PAGE_COPY } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { ForwardPicker } from "../chat/forward-picker";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesReadersChip } from "../minutes/minutes-readers";
import { minutesOpeningRoute } from "../resources/open-file";
import {
  changeSuggestionPath,
  channelPath,
  meetingMinutesPartPath,
} from "../shell/places";
import { color, size, space, text } from "../theme";
import { Header } from "../ui/header";
import type { MenuEntry } from "../ui/menu";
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
 * pushed at `/x/meeting?id=<minutes>` where `minutesOpening` sends them.
 * What an event's screen draws for its minutes, with nothing of an event:
 * the minutes' title and day, who posted them, the suggested-task card,
 * and the Summary, Notes and Tasks tabs. People is left out, as on web:
 * with no event there is no attendance to show. A Notes row pushes its
 * part (`/x/minutes-part?meeting=`).
 *
 * Minutes that turn out to have an event, or to be a draft, go on to where
 * `minutesOpening` says, in this screen's place; minutes that are gone say
 * so.
 */
export function MeetingMinutesScreen({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const viewerId = useViewerUserId();
  const minutes = useMeetingMinutes(meetingId);
  const minutesMenu = useMinutesMenu({ view: "event" });
  const [tab, setTab] = useState<EventPageTab | null>(null);
  const [sending, setSending] = useState(false);

  const elsewhere = minutes.status === "elsewhere" ? minutes.meeting : null;
  useEffect(() => {
    if (!elsewhere) return;
    router.replace(
      asRoute(minutesOpeningRoute(minutesOpening(elsewhere.id, elsewhere))),
    );
  }, [router, elsewhere]);

  const posted = minutes.status === "posted" ? minutes : null;
  const parts = posted
    ? minutesMenu.entriesFor(posted.meeting, {})
    : { rows: [], last: [] };
  const more: MenuEntry[] | undefined = posted
    ? [
        {
          label: MINUTES_CARD_WORDS.sendToChannel,
          icon: "message" as const,
          onSelect: () => setSending(true),
        },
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
      header={
        <Header
          lead="back"
          backTo={MINUTES_PAGE_COPY.back}
          thing={posted ? posted.title : undefined}
          more={more}
        />
      }
    >
      <View style={styles.body}>
        {posted && panels ? (
          <>
            <View style={[styles.inset, styles.head]}>
              <Text accessibilityRole="header" style={styles.title}>
                {posted.title}
              </Text>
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
      {posted ? (
        <ForwardPicker
          open={sending}
          viewerId={viewerId}
          title={MINUTES_CARD_WORDS.pickerTitle}
          onPick={(destination) => {
            stageMinutes(destination.id, stagedMinutesOf(posted.meeting));
            router.push(asRoute(channelPath(destination.id)));
          }}
          onClose={() => setSending(false)}
        />
      ) : null}
      {minutesMenu.dialogs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  inset: { paddingHorizontal: size.screenInset },
  head: { gap: space[1], alignItems: "flex-start" },
  title: { ...text("display"), color: color.text },
  subtitle: { ...text("label"), color: color.textMuted },
});
