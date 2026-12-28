import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  useChatOnly,
  useActivityStanding,
  usePermissionList,
  useServiceEntries,
  useViewerUserId,
} from "@repo/hooks";
import { onFirstTry } from "@repo/hooks/first-try";
import {
  hoursHeadlines,
  PROFILE_RECORDS_WORDS as WORDS,
  RECORD_COLORS,
  serviceEntries,
  serviceEntryMeta,
  serviceEntrySpoken,
  serviceEntryTitle,
  type ServiceEntryModel,
  type HoursView,
} from "@repo/hooks/profile-records";
import { OWN_PROFILE_WORDS } from "@repo/hooks/own-profile";
import { useOpenWhenAsked } from "@repo/hooks/use-open-when-asked";
import { useMyStudyPage } from "@repo/hooks/study-hours-page";
import { formatDayStub } from "@repo/formatting";
import { can } from "@repo/validation";
import { serviceEntryPath } from "../shell/places";
import { color, size, space, text } from "@repo/theme/phone";
import { KindDay } from "@repo/ui/phone/kind-mark";
import { TallyTile } from "@repo/ui/phone/tally";
import { AtInset } from "@repo/ui/phone/edge";
import { EmptyPlace } from "@repo/ui/phone/empty-place";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow, SkeletonTicket } from "@repo/ui/phone/skeleton";
import { tellAs } from "@repo/ui/phone/toast";
import { useLogHoursSheet } from "./log-hours-sheet";
import { useEntryActions } from "./service-entry-screen";
import { ViewWord } from "@repo/ui/phone/view-word";
import { RecordPage } from "./record-page";
import { StudyList } from "./study-list";

const tell = tellAs("hours-page: study line");

/**
 * Your hours, on web and the phone alike
 * (`apps/web/frapp/profile/hours-page.tsx`): two numbers, each on a card in
 * its color, then your service entries or your study sessions, one list at a
 * time, each by its day. The bar's button logs hours. The list's place is the
 * Profile screen's, so a notice can open either.
 *
 * An entry opens its own page (`service-entry-screen.tsx`). Study is the solo
 * timer and your sessions (`study-list.tsx`).
 */
export function HoursPage({
  view,
  onView,
  onBack,
  logRequested = false,
  onLogOpened,
}: {
  view: HoursView;
  onView: (view: HoursView) => void;
  onBack: () => void;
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
    <RecordPage
      title={OWN_PROFILE_WORDS.hours}
      onBack={onBack}
      main={
        view === "service" && mayLog && !none
          ? {
              label: WORDS.logHours,
              symbol: "hours",
              onPress: () => log.open(),
            }
          : undefined
      }
    >
      {onFirstTry(standing) ? (
        // The two numbers stand over everything else, so the page waits for them.
        <Skeleton label={WORDS.loadingHours}>
          <SkeletonTicket />
          <SkeletonRow lead="thing" />
          <SkeletonRow lead="thing" />
        </Skeleton>
      ) : (
        <View style={styles.body}>
          {heads.service || heads.study ? (
            <AtInset style={styles.heads}>
              <View style={styles.tiles}>
                {heads.service ? (
                  <TallyTile color={RECORD_COLORS.service} {...heads.service} />
                ) : null}
                {heads.study ? (
                  <TallyTile color={RECORD_COLORS.study} {...heads.study} />
                ) : null}
              </View>
              {heads.waiting ? (
                <Text style={styles.waiting}>{heads.waiting}</Text>
              ) : null}
            </AtInset>
          ) : null}

          <View>
            <View style={styles.views}>
              <ViewWord
                label={WORDS.hoursViews}
                value={view}
                onChange={onView}
                views={[
                  {
                    value: "service",
                    label: WORDS.service,
                    count:
                      entriesQuery.data === undefined
                        ? undefined
                        : entries.length,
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

            {view === "study" ? (
              <StudyList page={study} />
            ) : entriesQuery.isError && entriesQuery.data === undefined ? (
              <ErrorCard
                title={WORDS.hoursFailed}
                error={entriesQuery.error}
                onRetry={() => void entriesQuery.refetch()}
                retrying={entriesQuery.isFetching}
              />
            ) : entriesQuery.data === undefined ? (
              <Skeleton label={WORDS.loadingHours}>
                <SkeletonRow lead="thing" />
                <SkeletonRow lead="thing" />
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
          </View>
        </View>
      )}
      {log.sheet}
    </RecordPage>
  );
}

/** What you did, how long and where it stands, by its day. */
function ServiceRow({
  entry,
  onOpen,
}: {
  entry: ServiceEntryModel;
  onOpen: () => void;
}) {
  const actions = useEntryActions(entry);
  return (
    <>
      <Row
        track="Service entry"
        lead={
          <KindDay
            color={RECORD_COLORS.service}
            day={formatDayStub(entry.date)}
          />
        }
        title={serviceEntryTitle(entry)}
        meta={serviceEntryMeta(entry)}
        label={serviceEntrySpoken(entry)}
        wrap
        onOpen={onOpen}
        menu={actions.entries}
      />
      {actions.dialog}
    </>
  );
}

const styles = StyleSheet.create({
  body: { gap: space[5] },
  heads: { gap: space[2] },
  tiles: { flexDirection: "row", gap: space[3] },
  waiting: { ...text("meta"), color: color.textMuted },
  views: { paddingHorizontal: size.screenInset },
});
