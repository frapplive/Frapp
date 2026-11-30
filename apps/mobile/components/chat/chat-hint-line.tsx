import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  chatHintLine,
  endChatHint,
  isTaskHint,
  useChatHint,
  useDismissChatHint,
  useOpenChatHint,
  useNowDate,
  type AskCardEnd,
  type ChatHintState,
} from "@repo/hooks";
import { CHAT_HINT_COPY } from "@repo/validation";
import { AskCardGlyph } from "@/components/ask/ask-card-glyphs";
import { AskAnswerCards, type ActLink } from "@/components/ask/ask-proposal";
import { useAiReport } from "@/components/ai/report-ai-sheet";
import { CloseGlyph } from "@/components/control-glyphs";
import { useAskKept } from "@/lib/ask/kept-targets";
import { asRoute, openHref } from "@/lib/href";
import { typeRole, useFrappTheme } from "@/lib/theme";

type Tokens = ReturnType<typeof useFrappTheme>["tokens"];

/**
 * The hint under a message its sender just sent (#6299, `spec/behavior/ai.md`
 * § Hints on your own message). Web's twin is
 * `apps/web/components/chat/chat-hint-line.tsx`, with the same words in the
 * same order: the event's glyph, one fact, one action, a dismiss. "Make it
 * an event" draws Ask's own event card in its place under the message; its
 * Edit opens the event form as its own sheet, as a card in a channel does.
 */
export function ChatHintLine({
  messageId,
  stale,
}: {
  messageId: string;
  /** Deleted or edited since it was sent: what the hint read is gone. */
  stale: boolean;
}) {
  // Every row of the viewer's own reads the store; only one with a hint
  // mounts the rest (the client, the router, the card).
  const state = useChatHint(messageId);
  return state && !stale ? (
    <HintLine messageId={messageId} state={state} />
  ) : null;
}

/** The touch floor (P7.5): a 12pt glyph reaches 44 with 16 on each side. */
const GLYPH_SLOP = 16;
/** And a caption line, about 16 tall, with 14 above and below. */
const ACTION_SLOP = { top: 14, bottom: 14, left: 8, right: 8 };

function HintLine({
  messageId,
  state,
}: {
  messageId: string;
  state: ChatHintState;
}) {
  const dismiss = useDismissChatHint();
  const open = useOpenChatHint();
  const router = useRouter();
  const { tokens } = useFrappTheme();
  const now = useNowDate();
  const styles = createStyles(tokens);
  const { hint } = state;

  if (hint.status === "proposed" && state.open) {
    return <HintCard messageId={messageId} state={state} />;
  }

  const fact = chatHintLine(hint, now);
  if (!fact) return null;
  const muted = tokens.color.text.mutedForeground;
  return (
    <View style={styles.row} testID="chat-hint">
      <AskCardGlyph
        name={isTaskHint(hint) ? "task" : "event"}
        color={muted}
        size={12}
      />
      <Text
        style={styles.fact}
        accessibilityLabel={`${fact}. ${CHAT_HINT_COPY.onlyYou}`}
      >
        {fact}
      </Text>
      <Pressable
        accessibilityRole={hint.status === "proposed" ? "button" : "link"}
        hitSlop={ACTION_SLOP}
        onPress={() =>
          hint.status === "proposed"
            ? open(messageId)
            : openHref(
                router,
                asRoute(
                  `/event-details?id=${encodeURIComponent(hint.event.id)}`,
                ),
              )
        }
      >
        <Text style={styles.action}>
          {hint.status !== "proposed"
            ? CHAT_HINT_COPY.openEvent
            : isTaskHint(hint)
              ? CHAT_HINT_COPY.makeTask
              : CHAT_HINT_COPY.makeEvent}
        </Text>
      </Pressable>
      {hint.status === "proposed" && hint.weekly ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={ACTION_SLOP}
          onPress={() => open(messageId, "weekly")}
        >
          <Text style={styles.action}>{CHAT_HINT_COPY.makeWeekly}</Text>
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={CHAT_HINT_COPY.dismiss}
        hitSlop={GLYPH_SLOP}
        onPress={() => dismiss(messageId)}
      >
        <CloseGlyph size={12} color={muted} />
      </Pressable>
    </View>
  );
}

/**
 * The card, once asked for. Ask's reporting and kept edits are mounted here,
 * under the one opened hint, rather than on every row of the thread.
 */
function HintCard({
  messageId,
  state,
}: {
  messageId: string;
  state: ChatHintState;
}) {
  const router = useRouter();
  const reporting = useAiReport();
  const { kept, keep } = useAskKept();
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  if (state.hint.status !== "proposed") return null;
  const id = state.hint.suggestion.id;
  const ended: Record<string, AskCardEnd> = state.end
    ? { [id]: state.end as AskCardEnd }
    : {};
  return (
    <View style={styles.card}>
      <AskAnswerCards
        ids={[id]}
        ended={ended}
        onEnded={(_id, end) => endChatHint(messageId, end)}
        kept={kept}
        onKeep={keep}
        report={reporting}
        onOpen={(link: ActLink) => openHref(router, asRoute(link.href))}
      />
      {reporting.reportSheet}
    </View>
  );
}

function createStyles(tokens: Tokens) {
  return StyleSheet.create({
    row: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: tokens.spacing.xs,
      marginTop: 2,
    },
    fact: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
      flexShrink: 1,
    },
    action: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.foreground,
      fontWeight: "600",
    },
    card: {
      marginTop: tokens.spacing.sm,
      alignSelf: "stretch",
    },
  });
}
