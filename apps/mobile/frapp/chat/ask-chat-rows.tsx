import { useEffect } from "react";
import { View } from "react-native";
import { useRouter } from "expo-router";
import {
  useAskConversations,
  useOpenAskConversation,
} from "@repo/hooks";
import { ASK_COPY, ASK_HISTORY_COPY } from "@repo/validation";
import { asRoute } from "@/lib/href";
import { useOpenAsk } from "../ask/ask-open";
import {
  useAskBridgeAccess,
  useAskThreadState,
  useOpenAskThread,
} from "../ask/ask-open-context";
import { SHELL_PATHS } from "../shell/places";
import { emojiText } from "../ui/emoji";
import { Group, Row } from "../ui/row";
import { errorToast } from "../ui/toast";
import { Wordmark } from "../ui/wordmark";
import { IndentedRow } from "./thread-rows";

/** Latest Frapp Intelligence threads shown under its row on the phone (#8548). */
const MAX_THREADS = 2;

/**
 * Frapp Intelligence's row and its latest two threads pinned atop the phone
 * chat list (#8548), above every section regardless of filters. Shown only
 * for a member who has Frapp Intelligence (`useAskBridgeAccess() === "yes"`).
 */
export function AskChatRows() {
  const access = useAskBridgeAccess();
  if (access !== "yes") return null;
  return <AskChatRowsBody />;
}

function AskChatRowsBody() {
  const router = useRouter();
  const openAsk = useOpenAsk();
  const openThread = useOpenAskThread();
  const { conversationId, threadWorking } = useAskThreadState();
  const list = useAskConversations({ enabled: true });
  const { failure, start, clearFailure } = useOpenAskConversation((chat) => {
    openThread?.(chat);
    router.push(asRoute(SHELL_PATHS.ask));
  });
  useEffect(() => {
    if (!failure) return;
    const { id, gone } = failure;
    errorToast({
      line: gone ? ASK_HISTORY_COPY.gone : ASK_HISTORY_COPY.openFailed,
      track: "ask-chat-rows: thread didn't open",
      // A deleted thread can't open on a second try.
      retry: gone ? undefined : () => void start(id),
    });
    clearFailure();
  }, [failure, start, clearFailure]);

  const rows = list.isError ? [] : (list.data ?? []).slice(0, MAX_THREADS);

  const openThreadRow = (id: string) => {
    // Already on screen, or the open thread is waiting on an answer: show it
    // without re-fetching or dropping the question in flight.
    if (id === conversationId || threadWorking) {
      router.push(asRoute(SHELL_PATHS.ask));
      return;
    }
    void start(id);
  };

  return (
    <Group look="bare">
      <View testID="ask-chat-rows">
        <Row
          size="compact"
          title={ASK_COPY.name}
          titleNode={<Wordmark role="body" />}
          track="frapp intelligence: new thread"
          onOpen={() => openAsk()}
        />
        {rows.length > 0 ? (
          <View
            accessibilityLabel={ASK_HISTORY_COPY.title}
            testID="ask-thread-rows"
          >
            {rows.map((row, index) => (
              <IndentedRow
                key={row.id}
                lead="channel"
                last={index === rows.length - 1}
                label={row.title}
                track="frapp intelligence: open thread"
                testID="ask-thread-row"
                onOpen={() => openThreadRow(row.id)}
              >
                {emojiText(row.title, "body")}
              </IndentedRow>
            ))}
          </View>
        ) : null}
      </View>
    </Group>
  );
}
