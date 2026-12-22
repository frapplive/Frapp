import { useEffect, useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { MODULE_OFF_COPY } from "@repo/hooks/study/errors";
import {
  END_SESSION_CONFIRM,
  useStudySession,
  type StudySession,
} from "@/lib/study/use-study-session";
import { space } from "../theme";
import { Button } from "../ui/button";
import { Dialog } from "../ui/dialog";
import { useFailureToast } from "../ui/failure-toast";
import { Group } from "../ui/row";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { SessionList } from "./study/session-list";
import { SessionPane } from "./study/session-pane";
import { StartLine } from "./study/start-line";
import { StudyNotice } from "./study/study-notice";
import { PrimerSheet, ZoneSheet } from "./study/study-sheets";
import { STUDY_WORDS } from "./study/study-words";
import { usePointWords } from "@repo/hooks/use-point-words";

/**
 * The study session behind Profile › Hours › Study, held by the Profile
 * screen itself rather than by the panel (#7438). The panel is drawn only
 * while Profile shows Hours and Hours shows Study, and a session must not
 * stop with a tap on another tab: the heartbeat and the pause on leaving
 * the app live in this hook, so it is called once, where Profile is always
 * mounted, and handed down. The location primer is drawn here too, so the
 * hook can open and close it whatever tab is up.
 *
 * `shown` says whether the Study panel is on screen; the proximity loop
 * reads the member's position only then.
 */
export function useProfileStudy({ shown }: { shown: boolean }): {
  study: StudySession;
  primer: ReactNode;
} {
  const [primerOpen, setPrimerOpen] = useState(false);
  const sheets = useMemo(
    () => ({
      presentPrimer: () => setPrimerOpen(true),
      dismissPrimer: () => setPrimerOpen(false),
    }),
    [],
  );
  const words = usePointWords();
  const study = useStudySession(sheets, { watchProximity: shown, words });
  const primer = (
    <PrimerSheet
      open={primerOpen}
      canAskAgain={study.canAskForLocation}
      onAllow={study.handlePrimerAllow}
      onClose={() => setPrimerOpen(false)}
    />
  );
  return { study, primer };
}

/**
 * Profile › Hours › Study on the phone (#7438, epic #6454 step 3D6): a study
 * session starts, pauses, resumes and stops here, because a session only runs
 * on the phone (R15Profile, "Hours on the phone"). The Hours tab draws the
 * two numbers and the Service / Study switch above it; this is everything
 * under Study: the start line or the running session, then your sessions.
 *
 * The behaviour is today's Study hours screen's, the same hook
 * (`useStudySession`, held by the Profile screen through `useProfileStudy`
 * so a session outlives this panel): the server owns the clock, leaving the
 * app pauses and coming back resumes, a session ends only by a response
 * saying so, the location primer comes on the first Start, and a refusal
 * withdraws Start with its reason. Only the drawing is new.
 */
export function StudyPanel({ study }: { study: StudySession }) {
  const [zoneSheetOpen, setZoneSheetOpen] = useState(false);
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  const {
    zonesQuery,
    sessionsQuery,
    hoursEnabled,
    canManageZones,
    zones,
    session,
    notice,
    failure,
  } = study;
  const { setZoneSheetOpen: holdDistances } = study;
  // The picker goes with the panel: a hold left on would stop the distances
  // for good once the member switched tabs with it up.
  useEffect(() => () => holdDistances(false), [holdDistances]);

  // What Start or End failed at. The module being off is said by the panel
  // itself, and so is a refusal that holds Start back: it is why the button
  // is grey, for as long as it is (`StartLine`).
  const heldBack = study.writeRefused && !session;
  useFailureToast(hoursEnabled && !heldBack ? failure : null, {
    track: "study-panel: refused",
  });

  const openZones = (open: boolean) => {
    setZoneSheetOpen(open);
    // The hook holds the distances still while the picker is up, so its
    // rows don't reorder under the finger.
    study.setZoneSheetOpen(open);
  };

  function body() {
    // A switched-off module hides its surface, a running session included:
    // End, pause and heartbeat are all refused while it is off (the hook's
    // `applyResponse` brings the session back once a write gets through).
    if (!hoursEnabled) {
      return (
        <>
          <StudyNotice inset notice={notice} />
          <Group>
            <EmptyLine
              line={
                session ? MODULE_OFF_COPY.runningSession : MODULE_OFF_COPY.start
              }
            />
          </Group>
        </>
      );
    }
    if (sessionsQuery.isPending || zonesQuery.isPending) {
      return (
        <Skeleton label={STUDY_WORDS.loading}>
          <Group>
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
            <SkeletonRow lead="none" />
          </Group>
        </Skeleton>
      );
    }
    if (sessionsQuery.isError && sessionsQuery.data === undefined) {
      return (
        <>
          <StudyNotice inset notice={notice} />
          <ErrorCard
            title={STUDY_WORDS.sessionsFailed}
            error={sessionsQuery.error}
            onRetry={() => void sessionsQuery.refetch()}
            retrying={sessionsQuery.isFetching}
          />
        </>
      );
    }
    if (zonesQuery.isError && zonesQuery.data === undefined) {
      return (
        <>
          <StudyNotice inset notice={notice} />
          <ErrorCard
            title={STUDY_WORDS.zonesFailed}
            error={zonesQuery.error}
            onRetry={() => void zonesQuery.refetch()}
            retrying={zonesQuery.isFetching}
          />
        </>
      );
    }
    if (!session && zones.length === 0) {
      // Zones are drawn on a map, which only web has.
      return (
        <>
          <StudyNotice inset notice={notice} />
          <Group>
            <EmptyLine
              line={
                canManageZones
                  ? STUDY_WORDS.noZonesOfficer
                  : STUDY_WORDS.noZonesMember
              }
            />
          </Group>
        </>
      );
    }
    return (
      <>
        {session ? (
          <SessionPane
            seconds={study.seconds}
            zoneName={study.activeZone?.name ?? STUDY_WORDS.zone}
            isPaused={study.paused}
            isReportingStale={study.reportingStale}
            isEnding={study.isEnding}
            focus={study.focus}
            keepScreenOn={study.keepScreenOn}
            notice={notice}
            onToggleFocus={study.toggleFocus}
            onToggleKeepScreenOn={() =>
              study.setKeepScreenOn(!study.keepScreenOn)
            }
            onEnd={() => setConfirmingEnd(true)}
          />
        ) : (
          <StartLine
            zone={study.selectedZone}
            proximity={
              study.selectedZoneId
                ? (study.proximity?.get(study.selectedZoneId) ?? null)
                : null
            }
            canChooseZone={zones.length > 1}
            zoneSheetOpen={zoneSheetOpen}
            isStarting={study.isStarting}
            refusal={
              heldBack
                ? {
                    word: STUDY_WORDS.startRefused,
                    why: failure ?? MODULE_OFF_COPY.start,
                  }
                : null
            }
            notice={notice}
            onChooseZone={() => openZones(true)}
            onStart={study.handleStartPress}
          />
        )}
        <SessionList history={study.history} zoneNames={study.zoneNames} />
      </>
    );
  }

  return (
    <View style={styles.panel}>
      {body()}
      <ZoneSheet
        open={zoneSheetOpen}
        zones={zones}
        selectedZoneId={study.selectedZoneId}
        proximity={study.proximity}
        onPick={study.pickZone}
        onClose={() => openZones(false)}
      />
      <Dialog
        open={confirmingEnd}
        title={END_SESSION_CONFIRM.title}
        line={END_SESSION_CONFIRM.line}
        onClose={() => setConfirmingEnd(false)}
        actions={
          <>
            <Button
              size="base"
              label={END_SESSION_CONFIRM.keep}
              onPress={() => setConfirmingEnd(false)}
            />
            <Button
              size="base"
              variant="danger"
              label={END_SESSION_CONFIRM.end}
              onPress={() => {
                setConfirmingEnd(false);
                void study.endSession();
              }}
            />
          </>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: space[4] },
});
