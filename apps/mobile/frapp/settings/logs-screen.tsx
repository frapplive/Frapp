import { StyleSheet, View } from "react-native";
import {
  CHAPTER_LOGS_WORDS as WORDS,
  useChapterLogsSettings,
} from "@repo/hooks/chapter-logs-settings";
import type { ChapterLogRow } from "@repo/hooks/chapter-logs";
import { space } from "@repo/theme/phone";
import { ActiveFilterChips } from "@repo/ui/phone/active-filter-chips";
import { Button } from "@repo/ui/phone/button";
import { AtInset } from "@repo/ui/phone/edge";
import { Header } from "../ui/header";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { SETTINGS_LIST_TITLES } from "./settings-list";
import { ViewWord } from "@repo/ui/phone/view-word";
import { settingTestId } from "@repo/hooks/settings-search";

/**
 * Settings › Chapter › Logs on the phone (3F10, #7452; R15Settings): the
 * same rows, days and filters as web's `apps/web/frapp/settings/logs-page.tsx`,
 * from the one model (`@repo/hooks/chapter-logs-settings`). The Filter
 * button sits in the header and opens Kind, Person and When in a sheet; the
 * filters that are on are chips under it.
 */
export function LogsScreen({
  straight = false,
}: {
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const logs = useChapterLogsSettings();

  let body;
  if (!logs.access.reads) {
    body = <EmptyLine line={WORDS.cantOpen} />;
  } else if (logs.status === "loading") {
    body = (
      <Skeleton label={WORDS.loading}>
        <Group>
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
          <SkeletonRow lead="none" />
        </Group>
      </Skeleton>
    );
  } else if (logs.status === "error") {
    body = (
      <ErrorCard
        title={WORDS.loadError}
        error={logs.error ?? undefined}
        onRetry={logs.retry}
        retrying={logs.retrying}
      />
    );
  } else if (logs.status === "empty") {
    body = <EmptyLine line={logs.emptyLine} />;
  } else {
    body = (
      <>
        {logs.groups.map((group) => (
          <View key={group.day}>
            <SectionHeader title={group.day} />
            <Group>
              {group.rows.map((row) => (
                <LogRow key={row.id} row={row} />
              ))}
            </Group>
          </View>
        ))}
        {logs.hasMore ? (
          <AtInset style={styles.more}>
            <Button
              label={WORDS.more}
              pending={logs.loadingMore}
              onPress={logs.more}
            />
          </AtInset>
        ) : null}
      </>
    );
  }

  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      refreshable
      header={
        <Header
          title={WORDS.title}
          view={
            logs.access.reads ? (
              <ViewWord
                label={WORDS.title}
                filter={{ rows: logs.filterRows }}
              />
            ) : undefined
          }
        />
      }
    >
      <View testID={settingTestId("logs")} style={styles.stack}>
        <ActiveFilterChips filters={logs.filterRows} />
        {body}
      </View>
    </Screen>
  );
}

/** One change: who did what to what; the fields it changed; the time. */
function LogRow({ row }: { row: ChapterLogRow }) {
  const line = [row.actor, row.phrase, row.subject].filter(Boolean).join(" ");
  const changes = row.changes.length > 0 ? row.changes.join(" · ") : null;
  return (
    <Row
      size="large"
      title={line}
      meta={changes ? `${row.time} · ${changes}` : row.time}
    />
  );
}

const styles = StyleSheet.create({
  stack: { gap: space[4] },
  more: { alignItems: "flex-start" },
});
