import { useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import {
  LINKED_APPS_WORDS,
  SETTINGS_WINDOW_WORDS,
  linkedStatusLabel,
  settingsPageById,
  useCurrentChapter,
} from "@repo/hooks";
import {
  CLAUDE_SAMPLE,
  CLAUDE_WORDS,
  useClaudeLink,
  useClaudeQuestions,
  useDisconnectAiApp,
} from "@repo/hooks/ai-connections";
import { failureLine } from "@repo/hooks/error-copy";
import { color, size, space, text } from "@repo/theme/phone";
import {
  claudeChatUrl,
  CONTROL_WORDS,
  FRAPP_ERROR_WORDS,
} from "@repo/validation";
import { Bubble } from "@repo/ui/phone/bubble";
import { Button } from "@repo/ui/phone/button";
import { Dialog } from "@repo/ui/phone/dialog";
import { EmptyLine } from "@repo/ui/phone/empty-line";
import { ErrorCard } from "@repo/ui/phone/error-card";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { SectionHeader } from "@repo/ui/phone/section-header";
import { Skeleton, SkeletonRow } from "@repo/ui/phone/skeleton";
import { StringLights } from "@repo/ui/phone/string-lights";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";
import { StatusSymbol } from "@repo/ui/phone/word-mark";
import { Header } from "../ui/header";
import { Screen } from "../ui/screen";

/** Claude's own app takes both addresses, and the browser does without it. */
function openClaude(url: string): void {
  void Linking.openURL(url).catch(() =>
    errorToast({
      line: CLAUDE_WORDS.openFailed,
      track: "claude-screen: open failed",
    }),
  );
}

/**
 * Settings › Linked apps › Claude on the phone (#9371): web's page
 * (`apps/web/frapp/settings/claude-page.tsx`) in the same order and words,
 * with Connect in the phone's bar. Connecting is Claude's own app or site,
 * and the lights come on when the member is back from it.
 */
export function ClaudeScreen() {
  const { allowed, known, read, connected, addUrl } = useClaudeLink();
  const [asking, setAsking] = useState(false);
  const disconnect = useDisconnectAiApp();
  const connects = allowed && connected === false;
  return (
    <Screen
      bar={{
        backTo: settingsPageById("linked-apps").title,
        main:
          connects && addUrl
            ? {
                label: LINKED_APPS_WORDS.connect,
                onPress: () => openClaude(addUrl),
              }
            : null,
      }}
      header={
        <Header
          title={CLAUDE_WORDS.name}
          more={
            connected
              ? [
                  {
                    label: CLAUDE_WORDS.open,
                    icon: "opens",
                    opens: true,
                    onSelect: () => openClaude(claudeChatUrl()),
                  },
                  {
                    label: LINKED_APPS_WORDS.disconnect,
                    icon: "disconnect",
                    danger: true,
                    disabled: disconnect.isPending,
                    onSelect: () => setAsking(true),
                  },
                ]
              : undefined
          }
        />
      }
    >
      {connected !== undefined && allowed ? (
        <View style={styles.page}>
          <View style={styles.inset}>
            <StringLights lit={connected} />
          </View>
          {connected ? <AskClaude /> : <Sample />}
        </View>
      ) : known && !allowed ? (
        <EmptyLine line={SETTINGS_WINDOW_WORDS.notYours} />
      ) : read.isError ? (
        <ErrorCard
          title={CLAUDE_WORDS.loadFailed}
          error={read.error}
          retrying={read.isFetching}
          onRetry={() => void read.refetch()}
        />
      ) : read.isPaused ? (
        // The first read waits for the network: a retry can't help.
        <EmptyLine line={FRAPP_ERROR_WORDS.offlineLine} />
      ) : (
        <Skeleton label={CLAUDE_WORDS.name}>
          <Group>
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
            <SkeletonRow lead="none" size="compact" />
          </Group>
        </Skeleton>
      )}
      <Dialog
        track="claude-screen: disconnect"
        open={asking}
        title={CLAUDE_WORDS.asking.title}
        line={CLAUDE_WORDS.asking.line}
        onClose={() => setAsking(false)}
        actions={
          <>
            <Button
              label={CONTROL_WORDS.cancel}
              onPress={() => setAsking(false)}
            />
            <Button
              variant="danger"
              label={LINKED_APPS_WORDS.disconnect}
              onPress={() => {
                setAsking(false);
                disconnect.mutate("claude", {
                  onError: (error) =>
                    errorToast({
                      line: failureLine(error, CLAUDE_WORDS.disconnectFailed),
                      track: "claude-screen: disconnect failed",
                    }),
                });
              }}
            />
          </>
        }
      />
    </Screen>
  );
}

/** What it can answer. */
function Sample() {
  return (
    <View style={styles.sample}>
      <View style={styles.question}>
        <Bubble>
          <Text style={[text("body"), styles.words]}>
            {CLAUDE_SAMPLE.question}
          </Text>
        </Bubble>
      </View>
      <Group>
        {CLAUDE_SAMPLE.answer.map(({ day, what, when }) => (
          <Row
            key={day}
            size="compact"
            lead={
              <Text style={[text("meta"), styles.muted, styles.day]}>
                {day}
              </Text>
            }
            title={what}
            trailing={<Text style={[text("meta"), styles.muted]}>{when}</Text>}
          />
        ))}
      </Group>
    </View>
  );
}

/** The chapter it reads, and what to ask it. */
function AskClaude() {
  const chapterName = useCurrentChapter().data?.name;
  const questions = useClaudeQuestions();
  return (
    <>
      <View style={styles.chapter}>
        <StatusSymbol status="done" word={linkedStatusLabel("connected")} />
        <Text style={[text("body"), styles.words]} numberOfLines={1}>
          {chapterName}
        </Text>
      </View>
      <View>
        <SectionHeader title={CLAUDE_WORDS.ask} />
        <Group>
          {questions.map((question) => (
            <Row
              key={question}
              size="compact"
              title={question}
              track="Ask Claude question"
              onOpen={() => openClaude(claudeChatUrl(question))}
              trailing={
                <Symbol name="opens" size="small" tint={color.textMuted} />
              }
            />
          ))}
        </Group>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { gap: space[4] },
  sample: { gap: space[2.5] },
  // A `Group` stands in by this much on its own; these have to be told.
  inset: { marginHorizontal: size.screenInset },
  question: { alignItems: "flex-end", marginHorizontal: size.screenInset },
  words: { color: color.text, flexShrink: 1 },
  muted: { color: color.textMuted },
  day: { minWidth: size.timeColumn },
  chapter: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    marginHorizontal: size.screenInset,
    paddingHorizontal: space[1],
  },
});
