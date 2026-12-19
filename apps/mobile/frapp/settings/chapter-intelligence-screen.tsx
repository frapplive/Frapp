import { StyleSheet, View } from "react-native";
import {
  CHAPTER_INTELLIGENCE_WORDS as WORDS,
  useChapterIntelligenceSettings,
} from "@repo/hooks/chapter-intelligence-settings";
import { AI_SETTINGS_COPY } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "../theme";
import { Header } from "../ui/header";
import { Group, Row } from "../ui/row";
import { Screen } from "../ui/screen";
import { EmptyLine, ErrorCard, Skeleton, SkeletonRow } from "../ui/states";
import { Switch } from "../ui/switch";
import { toast } from "../ui/toast";
import { Footnote } from "./feature-page-screen";
import { SETTINGS_LIST_TITLES } from "./settings-list";

function tell(line: string) {
  toast({ line, track: "chapter-intelligence-screen: line" });
}

/**
 * Settings › Chapter › Frapp Intelligence on the phone (3F9, #7451;
 * R15Settings): the same four switches, words and order as web's
 * `apps/web/frapp/settings/chapter-intelligence-page.tsx`, from the one
 * model (`@repo/hooks/chapter-intelligence-settings`). Every officer who
 * opens it reads them; only the president changes them. A failed save says
 * so in a toast and the switch stays where the server has it.
 *
 * Diagnostics stays on web only, as today (Paul, 2026-11-27).
 */
export function ChapterIntelligenceScreen({
  straight = false,
}: {
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const { isOffline } = useConnection();
  const ai = useChapterIntelligenceSettings({ tell });

  let body;
  if (!ai.access.reads) {
    body = <EmptyLine line={WORDS.cantOpen} />;
  } else if (ai.status === "unavailable") {
    body = <EmptyLine line={WORDS.unavailable} />;
  } else if (ai.status === "loading") {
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
  } else if (ai.status === "error") {
    body = (
      <ErrorCard
        title={WORDS.loadFailed}
        onRetry={ai.retry}
        retrying={ai.retrying}
      />
    );
  } else {
    body = (
      <View>
        <Group setting="chapter-ai">
          {ai.rows.map((row) => {
            const drawn = (
              <Row
                key={row.key}
                title={row.label}
                meta={row.line}
                emphasis={row.muted ? "read" : "normal"}
                trailing={
                  <Switch
                    track="chapter-intelligence-screen: row label"
                    label={row.label}
                    checked={row.checked}
                    disabled={ai.pending || isOffline || row.waits}
                    locked={
                      ai.canChange ? false : AI_SETTINGS_COPY.presidentOnlyWord
                    }
                    onCheckedChange={(next) => void ai.flip(row.key, next)}
                  />
                }
              />
            );
            return row.nested ? (
              <View key={row.key} style={styles.nested}>
                {drawn}
              </View>
            ) : (
              drawn
            );
          })}
        </Group>
        {ai.footnote ? <Footnote>{ai.footnote}</Footnote> : null}
      </View>
    );
  }

  return (
    <Screen
      header={
        <Header
          lead="back"
          backTo={straight ? undefined : SETTINGS_LIST_TITLES.chapter}
          title={WORDS.title}
        />
      }
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nested: { paddingLeft: space[6] },
});
