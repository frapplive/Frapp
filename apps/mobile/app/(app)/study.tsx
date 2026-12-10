import { describeLoadFailure } from "@repo/hooks/error-copy";
import { useCallback, useRef } from "react";
import { Alert, StyleSheet, View } from "react-native";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import { useMyGoals } from "@repo/hooks";
import { SignetTokens } from "@repo/theme/signet";
import { ScreenShell } from "@/components/screen-shell";
import { useRefetchAll } from "@/components/pull-to-refresh";
import { BACK_TO_YOU } from "@/components/back-row";
import { SectionHeader } from "@/components/list-section";
import { ErrorState } from "@/components/state-block";
import { InlineNote } from "@/components/inline-note";
import { CardListSkeleton } from "@/components/card-list-skeleton";
import { CardMessages } from "@/components/card-messages";
import { SessionCard } from "@/components/study/session-card";
import { SessionRow } from "@/components/study/session-row";
import { StartCard, StartCardSkeleton } from "@/components/study/start-card";
import { WeekSummary } from "@/components/study/week-summary";
import { ZonePickerSheet } from "@/components/study/zone-picker-sheet";
import { LocationPrimerSheet } from "@/components/study/location-primer-sheet";
import { MODULE_OFF_COPY } from "@repo/hooks/study/errors";
import {
  END_SESSION_CONFIRM,
  useStudySession,
} from "@/lib/study/use-study-session";
import { useFrappTheme } from "@/lib/theme";

/**
 * s10 — Study hours (`canvas-screens.dc.html`, `id="s10"`).
 *
 * Composition only. The session's state machine, and the three rules it
 * exists to obey, are `useStudySession`'s (`lib/study/use-study-session.ts`),
 * which the new Frapp's Profile › Hours › Study draws too (#7438); every
 * platform-free rule lives in `@repo/hooks/study/`.
 */
export default function StudyScreen() {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const zoneSheetRef = useRef<BottomSheetModal>(null);
  const primerSheetRef = useRef<BottomSheetModal>(null);
  const study = useStudySession({
    presentPrimer: () => primerSheetRef.current?.present(),
    dismissPrimer: () => primerSheetRef.current?.dismiss(),
  });
  const {
    zonesQuery,
    sessionsQuery,
    chapterQuery,
    hoursEnabled,
    canManageZones,
    zones,
    zoneNames,
    history,
    session,
    paused,
    reportingStale,
    selectedZoneId,
    selectedZone,
    activeZone,
    proximity,
    notice,
    failure,
    writeRefused,
    isStarting,
    isEnding,
    canAskForLocation,
    weekTotals,
    keepScreenOn,
    setKeepScreenOn,
    setZoneSheetOpen,
    endSession,
  } = study;
  // The week's goal (#1062): This week draws "of 6h" and a meter when
  // the chapter sets the member one. The minutes stay this screen's own, so a
  // failed read only drops the goal.
  const myGoals = useMyGoals();
  // A refetched page adopts a session and never clears one (the hook), so a
  // pull cannot end a live session.
  const refresh = useRefetchAll([chapterQuery, zonesQuery, sessionsQuery]);

  const confirmEnd = useCallback(() => {
    Alert.alert(END_SESSION_CONFIRM.title, END_SESSION_CONFIRM.line, [
      { text: END_SESSION_CONFIRM.keep, style: "cancel" },
      {
        text: END_SESSION_CONFIRM.end,
        style: "destructive",
        onPress: () => void endSession(),
      },
    ]);
  }, [endSession]);


  /**
   * The notice and failure lines, for a body with no card to carry them.
   *
   * With a card on screen they go inside it, under its button (`StartCard`,
   * `SessionCard`): inserted above the card, they pushed the card, the button
   * the member had just tapped and the whole list down. A body without a card
   * (an error, no zones) has nothing below the line to jump, and a notice
   * that a session ended must still reach the member there.
   */
  const standaloneMessages = (
    <CardMessages
      notice={notice}
      failure={failure}
      align="left"
      placement="screen"
    />
  );

  function renderBody() {
    // No `NoChapterState` branch. `GET /v1/study-sessions` resolves a sole
    // membership server-side, so it works without an `active_chapter_id` claim —
    // and `chapterId` is null whenever that claim is absent, so any such
    // branch would swallow every genuine fetch failure into "No chapter
    // selected", which carries no retry control.
    //
    // A switched-off module hides its surface (`spec/ui/design-system/README.md`
    // § What "fail fast" means concretely, rule 4), and that includes a session
    // still running under it: End, pause and heartbeat are all refused while
    // the module is off, and nothing sweeps a stale session, so its card would
    // tick a clamped timer beside an End that can't work, for as long as the
    // module stays off. The body names the session instead. Underneath, an
    // unpaused foregrounded session keeps heartbeating, and a paused one
    // retries its resume on the next return to the app; the first of those
    // to get through refetches this payload (`applyResponse`). Within
    // `HEARTBEAT_STALE_MINUTES` (10) of an unpaused session's last banked
    // heartbeat, or inside a paused one's grace window, that brings the card
    // back. Past it, the write settles the session instead (EXPIRED with
    // nothing credited, or PAUSED_EXPIRED with its pre-pause time, per
    // `spec/behavior/study-sessions.md`), and the screen goes to Start with
    // the ended notice.
    if (!hoursEnabled) {
      return (
        <>
          {/* The notice only. No failure line applies here: each one is about
              a card, an End or a Start this screen has replaced, and its body
              already says why nothing here works (#2718). */}
          <CardMessages
            notice={notice}
            failure={null}
            align="left"
            placement="screen"
          />
          <InlineNote>
            {session ? MODULE_OFF_COPY.runningSession : MODULE_OFF_COPY.start}
          </InlineNote>
        </>
      );
    }

    if (sessionsQuery.isPending || zonesQuery.isPending) {
      return (
        <CardListSkeleton
          label="Loading study zones"
          card={<StartCardSkeleton />}
          summary
          rows={3}
        />
      );
    }

    if (sessionsQuery.isError && sessionsQuery.data === undefined) {
      return (
        <>
          {standaloneMessages}
          <ErrorState
            title="Couldn't load study hours"
            body={describeLoadFailure(sessionsQuery.error)}
            onRetry={() => void sessionsQuery.refetch()}
            isRetrying={sessionsQuery.isFetching}
          />
        </>
      );
    }

    if (zonesQuery.isError && zonesQuery.data === undefined) {
      return (
        <>
          {standaloneMessages}
          <ErrorState
            title="Couldn't load study zones"
            body={describeLoadFailure(zonesQuery.error)}
            onRetry={() => void zonesQuery.refetch()}
            isRetrying={zonesQuery.isFetching}
          />
        </>
      );
    }

    if (!session && zones.length === 0) {
      return (
        <>
          {standaloneMessages}
          {/* Empty-states plan rule 7: one line (writing.md § Study session).
              Zones are drawn on a map, which only web has. */}
          <InlineNote>
            {canManageZones
              ? "No study zones yet. Add one from Frapp on the web."
              : "No study zones yet. An officer adds them."}
          </InlineNote>
        </>
      );
    }

    return (
      <>
        {session ? (
          <SessionCard
            seconds={study.seconds}
            zoneName={activeZone?.name ?? "Study zone"}
            isPaused={paused}
            isReportingStale={reportingStale}
            isEnding={isEnding}
            notice={notice}
            failure={failure}
            onEnd={confirmEnd}
            focus={study.focus}
            onToggleFocus={study.toggleFocus}
            keepScreenOn={keepScreenOn}
            onToggleKeepScreenOn={() => setKeepScreenOn(!keepScreenOn)}
          />
        ) : (
          <StartCard
            zone={selectedZone}
            proximity={
              selectedZoneId ? (proximity?.get(selectedZoneId) ?? null) : null
            }
            canChooseZone={zones.length > 1}
            isStarting={isStarting}
            isBlocked={writeRefused}
            notice={notice}
            failure={failure}
            onChooseZone={() => {
              setZoneSheetOpen(true);
              zoneSheetRef.current?.present();
            }}
            onStart={study.handleStartPress}
          />
        )}

        <WeekSummary
          minutes={weekTotals.minutes}
          sessionCount={weekTotals.count}
          goalMinutes={myGoals.data?.study ?? null}
        />

        {history.length > 0 ? (
          <>
            <SectionHeader>Recent sessions</SectionHeader>
            <View style={styles.rows}>
              {history.slice(0, 10).map((row, index, all) => (
                <SessionRow
                  key={row.id}
                  session={row}
                  zoneName={
                    (row.geofenceId && zoneNames.get(row.geofenceId)) || null
                  }
                  isLast={index === all.length - 1}
                />
              ))}
            </View>
          </>
        ) : (
          // Rules 1 and 7: the section keeps its place and says it's empty.
          <>
            <SectionHeader>Recent sessions</SectionHeader>
            <InlineNote>No sessions yet.</InlineNote>
          </>
        )}
      </>
    );
  }

  return (
    <ScreenShell back={BACK_TO_YOU} title="Study hours" refresh={refresh}>
      {renderBody()}

      <ZonePickerSheet
        ref={zoneSheetRef}
        zones={zones}
        selectedZoneId={selectedZoneId}
        proximity={proximity}
        onDismiss={() => setZoneSheetOpen(false)}
        onSelect={study.pickZone}
      />

      <LocationPrimerSheet
        ref={primerSheetRef}
        canAskAgain={canAskForLocation}
        onAllow={study.handlePrimerAllow}
        onDismiss={() => primerSheetRef.current?.dismiss()}
      />
    </ScreenShell>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    rows: {
      marginTop: tokens.spacing.xs,
    },
  });
}
