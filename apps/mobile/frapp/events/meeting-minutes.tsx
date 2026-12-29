import { useEffect } from "react";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { minutesOpening } from "@repo/hooks";
import { useMeetingMinutes } from "@repo/hooks/event-minutes";
import { MINUTES_PAGE_COPY } from "@repo/validation";
import { space } from "@repo/theme/phone";
import { asRoute } from "@/lib/href";
import { LinkMeeting } from "../minutes/link-meeting";
import { MinutesBars } from "../minutes/minutes-bars";
import { useMinutesMenu } from "../minutes/minutes-menu";
import { MinutesRead, MinutesRows } from "../minutes/minutes-read";
import { MinutesFoot } from "../minutes/minutes-readers";
import { MinutesTicket } from "../minutes/minutes-ticket";
import { minutesOpeningRoute } from "../resources/open-file";
import {
  changeSuggestionPath,
  meetingMinutesPartPath,
  PLACE_PATHS,
} from "../shell/places";
import { Header } from "../ui/header";
import type { MenuEntry } from "@repo/ui/phone/menu";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { SuggestedTaskCard } from "./suggested-task-card";
import { handSuggestionChange } from "./suggestion-change";

/**
 * Posted minutes with no event on their own screen (#7809), web's
 * `MeetingMinutesPage` (`apps/web/frapp/events/meeting-minutes-page.tsx`):
 * pushed at `/meeting?id=<minutes>` where `minutesOpening` sends them. What
 * an event's screen draws for its minutes, under a ticket with a calendar on
 * its stub, and Link a meeting on it for an officer who can edit them
 * (#8302). There is no People: with no event nobody was marked.
 *
 * Minutes that turn out to have an event, or to be a draft, go on to where
 * `minutesOpening` says, in this screen's place; minutes that are gone say
 * so.
 */
export function MeetingMinutesScreen({ meetingId }: { meetingId: string }) {
  const router = useRouter();
  const minutes = useMeetingMinutes(meetingId);
  // This screen is only its minutes, so it goes when they do.
  const minutesMenu = useMinutesMenu({
    view: "event",
    onDeleted: () =>
      router.canGoBack() ? router.back() : router.replace(PLACE_PATHS.calendar),
  });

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
        ...parts.rows,
        // Delete minutes sits under a line, as on an event's ⋯ (#7897).
        ...(parts.last.length > 0 ? ["separator" as const, ...parts.last] : []),
      ]
    : undefined;

  return (
    <Screen
      refreshable
      header={<Header thing={posted?.meeting.event_name} more={more} />}
    >
      <View style={styles.body}>
        {posted ? (
          <>
            <MinutesTicket meeting={posted.meeting}>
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
            </MinutesTicket>
            <SuggestedTaskCard
              meeting={posted.meeting}
              onChangeFirst={(change) => {
                handSuggestionChange(change);
                router.push(asRoute(changeSuggestionPath()));
              }}
            />
            <MinutesRead minutes={posted} />
            <MinutesRows
              rows={posted.parts}
              onOpen={(part) =>
                router.push(asRoute(meetingMinutesPartPath(meetingId, part)))
              }
            />
            <MinutesFoot
              meeting={posted.meeting}
              writtenBy={posted.writtenBy}
            />
          </>
        ) : minutes.status === "none" ? (
          <EmptyLine line={MINUTES_PAGE_COPY.gone} />
        ) : minutes.status === "error" ? (
          <ErrorCard
            title={MINUTES_PAGE_COPY.cantLoad}
            error={minutes.error}
            retrying={minutes.retrying}
            onRetry={minutes.retry}
          />
        ) : (
          <MinutesBars ticket />
        )}
      </View>
      {minutesMenu.dialogs}
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
});
