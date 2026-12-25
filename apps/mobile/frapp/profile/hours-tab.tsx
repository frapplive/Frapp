import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChatOnly,
  useActivityStanding,
  useMemberDisplayNames,
  usePermissionList,
  useServiceEntries,
  useViewerUserId,
} from "@repo/hooks";
import {
  hoursHeadlines,
  PROFILE_RECORDS_WORDS as WORDS,
  serviceEntries,
  serviceEntryMeta,
  serviceEntryTitle,
  serviceSymbol,
  serviceSymbolDetail,
  type HoursHeadline,
  type ServiceEntryModel,
  type HoursView,
} from "@repo/hooks/profile-records";
import { useOpenWhenAsked } from "@repo/hooks/use-open-when-asked";
import { useMyStudyPage } from "@repo/hooks/study-hours-page";
import { can } from "@repo/validation";
import { serviceEntryPath } from "../shell/places";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "../ui/button";
import { EmptyPlace } from "../ui/empty-place";
import { Group, Row } from "../ui/row";
import { ViewSwitch } from "../ui/segments";
import { ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { StatusSymbol } from "../ui/status-symbol";
import { tellAs } from "../ui/toast";
import { useLogHoursSheet } from "./log-hours-sheet";
import { useEntryActions } from "./service-entry-screen";
import { StudyList } from "./study-list";

const tell = tellAs("hours-tab: study line");

/**
 * Your Profile's Hours tab on the phone (#6454 step 3D6, #7438; R9bPhones,
 * R15Profile, "Hours on the phone"): web's
 * `apps/web/frapp/profile/hours-tab.tsx`, in its order and words. Two
 * numbers, then one list at a time under the Service / Study switch.
 *
 * Service entries wear their state as a symbol, the word on a tap, and push
 * the entry's own page (`service-entry-screen.tsx`). Study is the solo
 * timer and your sessions (`study-list.tsx`, #8758). The switch's place is
 * the Profile screen's, so a notice can open either.
 */
export function HoursTab({
  view,
  onView,
  logRequested = false,
  onLogOpened,
}: {
  view: HoursView;
  onView: (view: HoursView) => void;
  /** New's Log hours named in the route: open the sheet, once. */
  logRequested?: boolean;
  /** Called once the asked-for sheet is open, to drop the mark. */
  onLogOpened?: () => void;
}) {
  const router = useRouter();
  const standing = useActivityStanding();
  const viewerId = useViewerUserId();
  const entriesQuery = useServiceEntries(viewerId ?? undefined, undefined, {
    enabled: Boolean(viewerId),
  });
  const study = useMyStudyPage({ tell });
  const log = useLogHoursSheet();
  // Filing an entry is `service:log`, as the legacy log screens gate it.
  const chatOnly = useChatOnly();
  const mayLog = can("service:log", usePermissionList()) && !chatOnly;
  useOpenWhenAsked(logRequested && mayLog, () => log.open(), onLogOpened);
  const heads = hoursHeadlines(standing.data);
  const entries = serviceEntries(entriesQuery.data);
  // Nothing logged yet: the empty place's own button logs the first.
  const none = entriesQuery.data !== undefined && entries.length === 0;

  return (
    <View style={styles.body}>
      {heads.service || heads.study ? (
        <View style={[styles.inset, styles.heads]}>
          <View style={styles.tiles}>
            {heads.service ? <Tile head={heads.service} /> : null}
            {heads.study ? <Tile head={heads.study} /> : null}
          </View>
          {heads.waiting ? (
            <Text style={styles.meta}>{heads.waiting}</Text>
          ) : null}
        </View>
      ) : null}

      <View style={[styles.inset, styles.switchRow]}>
        <View style={styles.switch}>
          <ViewSwitch
            label={WORDS.hoursViews}
            value={view}
            onChange={onView}
            views={[
              {
                value: "service",
                label: WORDS.service,
                count:
                  entriesQuery.data === undefined ? undefined : entries.length,
              },
              {
                value: "study",
                label: WORDS.study,
                count:
                  study.query.data === undefined
                    ? undefined
                    : study.rows.length,
              },
            ]}
          />
        </View>
        {view === "service" && mayLog && !none ? (
          <Button
            variant="main"
            size="large"
            label={WORDS.logHours}
            onPress={() => log.open()}
          />
        ) : null}
      </View>

      {view === "study" ? (
        <StudyList page={study} />
      ) : entriesQuery.isError && entriesQuery.data === undefined ? (
        <View style={styles.inset}>
          <ErrorCard
            title={WORDS.hoursFailed}
            error={entriesQuery.error}
            onRetry={() => void entriesQuery.refetch()}
            retrying={entriesQuery.isFetching}
          />
        </View>
      ) : entriesQuery.data === undefined ? (
        <Skeleton label={WORDS.loadingHours}>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Skeleton>
      ) : entries.length === 0 ? (
        <EmptyPlace
          place="serviceHours"
          onAdd={mayLog ? () => log.open() : undefined}
        />
      ) : (
        <Group>
          {entries.map((entry) => (
            <ServiceRow
              key={entry.id}
              entry={entry}
              onOpen={() => router.push(serviceEntryPath(entry.id))}
            />
          ))}
        </Group>
      )}
      {log.sheet}
    </View>
  );
}

/** One of the two numbers: "3 of 5 service hours". */
function Tile({ head }: { head: HoursHeadline }) {
  return (
    <View style={styles.tile} accessible accessibilityLabel={head.spoken}>
      <Text style={styles.figureLine}>
        <Text style={styles.figure}>{head.figure}</Text>
        {head.of ? <Text style={styles.of}>{`  ${head.of}`}</Text> : null}
      </Text>
      <Text style={styles.meta}>{head.label}</Text>
    </View>
  );
}

/** A service row: what you did, the day and how long, and its symbol. */
function ServiceRow({
  entry,
  onOpen,
}: {
  entry: ServiceEntryModel;
  onOpen: () => void;
}) {
  const faces = useMemberDisplayNames();
  const actions = useEntryActions(entry);
  const symbol = serviceSymbol(entry.status);
  return (
    <>
      <Row
        title={serviceEntryTitle(entry)}
        meta={serviceEntryMeta(entry)}
        onOpen={onOpen}
        menu={actions.entries}
        trailing={
          <StatusSymbol
            status={symbol.status}
            word={symbol.word}
            detail={serviceSymbolDetail(
              entry,
              entry.reviewedBy ? faces.nameFor(entry.reviewedBy) : null,
            )}
          />
        }
      />
      {actions.dialog}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[4] },
  inset: { paddingHorizontal: size.screenInset },
  heads: { gap: space[2] },
  tiles: { flexDirection: "row", gap: space[2] },
  tile: {
    flex: 1,
    paddingHorizontal: size.controlInset,
    paddingVertical: space[3],
    borderRadius: radius.group,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  figureLine: { color: color.text },
  figure: { ...text("display", "light"), color: color.text },
  of: { ...text("meta"), color: color.textMuted },
  meta: { ...text("meta"), color: color.textMuted },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space[2] },
  switch: { flex: 1 },
});
