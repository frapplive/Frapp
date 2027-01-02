import { StyleSheet, View } from "react-native";
import {
  CHAPTER_INTELLIGENCE_WORDS as WORDS,
  useChapterIntelligenceSettings,
} from "@repo/hooks/chapter-intelligence-settings";
import { AI_SETTINGS_COPY } from "@repo/validation";
import { useConnection } from "@/lib/connection/use-connection";
import { space } from "@repo/theme/phone";
import { Header } from "../ui/header";
import { Group, GroupNote } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Screen } from "../ui/screen";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { Switch } from "@repo/ui/phone/switch";
import { tellAs } from "@repo/ui/phone/toast";
import { SETTINGS_LIST_TITLES } from "./settings-list";

const tell = tellAs("chapter-intelligence-screen: line");

/**
 * Settings › Chapter › Frapp Intelligence on the phone (3F9, #7451;
 * R15Settings): the same four switches, words and order as web's
 * `apps/web/frapp/settings/chapter-intelligence-page.tsx`, from the one
 * model (`@repo/hooks/chapter-intelligence-settings`). Every officer who
 * opens it reads them; only the president changes them. A failed save says
 * so in a toast and the switch stays where the server has it.
 */
export function ChapterIntelligenceScreen({
  straight = false,
}: {
  item?: string;
  /** Opened in its list's place: back names no list. */
  straight?: boolean;
}) {
  const { isOffline } = useConnection();
  const ai = useChapterIntelligenceSettings({ tell, isOffline });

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
  } else if (ai.status === "offline") {
    body = <EmptyLine line={WORDS.offline} />;
  } else if (ai.failed) {
    body = (
      <ErrorCard
        title={WORDS.loadFailed}
        error={ai.failed.error}
        onRetry={ai.failed.retry}
        retrying={ai.failed.retrying}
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
                    disabled={ai.held || row.waits}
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
        {ai.footnote ? <GroupNote>{ai.footnote}</GroupNote> : null}
      </View>
    );
  }

  return (
    <Screen
      bar={{ backTo: straight ? undefined : SETTINGS_LIST_TITLES.chapter }}

      header={<Header title={WORDS.title} />}
    >
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  nested: { paddingLeft: space[6] },
});
