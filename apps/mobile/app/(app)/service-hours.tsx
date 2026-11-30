import { describeLoadFailure } from "@repo/hooks/error-copy";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import type { BottomSheetModal } from "@gorhom/bottom-sheet";
import {
  ownServiceStats,
  ownServiceTotals,
  useActiveChapterId,
  useCurrentUser,
  usePermissionList,
  useServiceEntries,
  useSemesters,
  useServiceSemesterStart,
  useViewerUserId,
} from "@repo/hooks";
import { can, statusLabel } from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { ScreenShell } from "@/components/screen-shell";
import { useRefetchAll } from "@/components/pull-to-refresh";
import { BACK_TO_YOU } from "@/components/back-row";
import { HistoryRow, HistoryRowsSkeleton } from "@/components/history-row";
import { SectionHeader } from "@/components/list-section";
import { LogHoursSheet } from "@/components/service-hours/log-hours-sheet";
import { StatusChip } from "@/components/status-chip";
import { InlineNote } from "@/components/inline-note";
import { ErrorState, SkeletonRegion } from "@/components/state-block";
import {
  selectServiceEntryRows,
  serviceStatusHue,
} from "@/lib/more/service-hours";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { pageSurfaces } from "@/lib/surfaces";

/**
 * Service hours: the member's approved hours this semester and all time with
 * what is pending beside them, their history, and the s20 "Log service hours"
 * sheet (`components/service-hours/log-hours-sheet.tsx`). The three stats are
 * web's Service hours panel's, from one shared model (`ownServiceStats`,
 * #5579), so the same entries read the same on both apps.
 *
 * The list is the member's own history: `GET /v1/service-entries` pins a
 * non-admin's read to their own id server-side, so no client-side filter makes
 * that true and none pretends to.
 *
 * Drawn like its sibling "my numbers" screens, s10 Study and s11 Dues: each
 * stat a sentence-case caption over its figure, in one edged card, then the
 * board's unboxed history rows (`HistoryRow`). The board never drew this
 * screen, so the siblings are the reference.
 */
export default function ServiceHoursScreen() {
  const canLog = can("service:log", usePermissionList());
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  const sheetRef = useRef<BottomSheetModal>(null);

  // Scoped to the viewer on purpose. Unscoped, this endpoint returns the whole
  // chapter to anyone holding `service:approve` — so an officer saw every
  // member's entries in a list whose rows carry no name, and the "Approved"
  // card totalled the chapter's minutes under a screen that says "you've
  // logged". `null` is "/v1/users/me has not answered yet", so the request
  // waits rather than firing once unscoped.
  const viewerUserId = useViewerUserId();
  // The query behind `useViewerUserId`, for its error state: the helper reports a
  // failed `/v1/users/me` as `null`, the same value it means by "pending", and
  // the read below is gated on that id — so without this the screen shimmers
  // forever on a dead call, with no retry to escape by. The C3 ruling, as dues
  // and tasks already apply it.
  const viewerQuery = useCurrentUser();
  const chapterId = useActiveChapterId();
  const entriesQuery = useServiceEntries(viewerUserId ?? undefined, undefined, {
    enabled: !!viewerUserId,
  });
  // The pull skips the entries while they wait on the id, as the read
  // itself does: unscoped, it is the chapter-wide list above.
  // This semester's first day (`useServiceSemesterStart` reads the same
  // archives), so a pull retries "This semester" after a failed read too.
  const semestersQuery = useSemesters();
  const refresh = useRefetchAll([viewerQuery, entriesQuery, semestersQuery]);

  const rows = useMemo(
    () => selectServiceEntryRows(entriesQuery.data),
    [entriesQuery.data],
  );
  const semester = useServiceSemesterStart();
  const stats = useMemo(
    () =>
      ownServiceStats(
        ownServiceTotals(
          rows.map((row) => ({
            status: row.status,
            date: row.date,
            duration_minutes: row.durationMinutes,
          })),
          semester.start,
        ),
        // Only stated once the entries are in hand: `rows` is empty while
        // the read is pending or failed, and a "0" then would be a lie to a
        // member with hours banked.
        { ready: entriesQuery.isSuccess, semesterUnreadable: semester.isError },
      ),
    [rows, semester.start, semester.isError, entriesQuery.isSuccess],
  );

  // The clock the sheet's date chips read. Re-read each time the sheet opens,
  // and when the app comes back to the foreground: a tab screen is never
  // unmounted and the JS context survives days of backgrounding, so a clock
  // read once would offer "Today" as the day the screen first mounted, and a
  // sheet left up overnight would file the evening before under "Today".
  const [now, setNow] = useState(() => new Date());
  const openSheet = useCallback(() => {
    setNow(new Date());
    sheetRef.current?.present();
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") setNow(new Date());
    });
    return () => subscription.remove();
  }, []);

  function renderList() {
    if (viewerQuery.isError && viewerQuery.data === undefined) {
      return (
        <ErrorState
          title="Couldn't load your account"
          body={describeLoadFailure(viewerQuery.error)}
          onRetry={() => void viewerQuery.refetch()}
          isRetrying={viewerQuery.isFetching}
        />
      );
    }

    // `viewerUserId === null` here is "/v1/users/me has not answered yet" — the
    // error case is already handled above. The entries query is disabled until
    // the id lands, so `isPending` alone would not cover it.
    if (viewerUserId === null || entriesQuery.isPending)
      return (
        <SkeletonRegion label="Loading service entries" flush>
          {/* About an "Approved" chip's width, where each status lands. */}
          <HistoryRowsSkeleton
            rows={3}
            trailingWidth={tokens.spacing["3xl"] + tokens.spacing.xl}
          />
        </SkeletonRegion>
      );
    if (entriesQuery.isError && entriesQuery.data === undefined) {
      return (
        <ErrorState
          title="Couldn't load your service hours"
          body={describeLoadFailure(entriesQuery.error)}
          onRetry={() => void entriesQuery.refetch()}
          isRetrying={entriesQuery.isFetching}
        />
      );
    }
    if (rows.length === 0) {
      return (
        // Empty-states plan rule 7: one line, pointing a member who can log
        // to the screen's + (writing.md § Service Hours).
        <InlineNote>
          {canLog
            ? "No service logged yet. Tap + to log your first hours."
            : "No service logged yet."}
        </InlineNote>
      );
    }
    return (
      <View>
        {rows.map((row, index) => (
          <HistoryRow
            key={row.id}
            title={row.description}
            meta={row.meta}
            isLast={index === rows.length - 1}
            trailing={
              <StatusChip
                label={statusLabel("serviceEntry", row.status)}
                hue={serviceStatusHue(row.status, tokens)}
              />
            }
          />
        ))}
      </View>
    );
  }

  return (
    <ScreenShell
      back={BACK_TO_YOU}
      title="Service hours"
      refresh={refresh}
      // Filing is `service:log` (`POST /v1/service-entries`), which the seeded
      // New Member and Alumni roles don't hold: they see their history only.
      createAction={
        canLog ? { label: "Log service hours", onPress: openSheet } : undefined
      }
    >
      <View style={styles.summaryCard}>
        {stats.map((stat) => (
          <View
            key={stat.label}
            style={styles.stat}
            accessible
            accessibilityLabel={stat.spoken}
          >
            <Text style={styles.statLabel}>{stat.label}</Text>
            <Text style={styles.statValue} numberOfLines={1}>
              {stat.value ?? "–"}
            </Text>
            <Text style={styles.statDetail} numberOfLines={1}>
              {stat.detail ?? " "}
            </Text>
          </View>
        ))}
      </View>

      <SectionHeader>History</SectionHeader>
      {renderList()}

      <LogHoursSheet
        // A new sheet per chapter: a kept entry belongs to the chapter it was
        // started in, and a photo path the sheet holds after a failed create
        // names a path minted under the chapter it was sent from.
        key={chapterId ?? "no-chapter"}
        ref={sheetRef}
        now={now}
        // Kept past this screen (#4593): going back and coming here again
        // opens Log hours on the entry left in it.
        keptDraft="service-hours-log"
      />
    </ScreenShell>
  );
}

function createStyles(tokens: SignetTokens) {
  const surfaces = pageSurfaces(tokens);
  return StyleSheet.create({
    summaryCard: {
      flexDirection: "row",
      gap: tokens.spacing.md,
      borderRadius: tokens.radius.cardLarge,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      backgroundColor: surfaces.card,
      padding: tokens.spacing.lg,
    },
    stat: {
      flex: 1,
      minWidth: 0,
      gap: tokens.spacing.xs,
    },
    statLabel: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    // Title, not headline: three across a 375pt phone leave each figure about
    // 95pt, and "12h 30m" at the 24pt headline is about 101pt.
    statValue: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.foreground,
      fontVariant: ["tabular-nums"],
    },
    statDetail: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
  });
}
