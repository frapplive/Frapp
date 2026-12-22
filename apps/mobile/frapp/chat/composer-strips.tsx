import type { ComponentProps } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ComposerModel } from "@repo/chat-core/composer-model";
import type { ComposerTarget } from "@repo/chat-core/composer-target";
import {
  ASK_MENTION_NAME,
  ASK_POST_COPY,
  COMPOSER_WORDS,
} from "@repo/validation";
import {
  color,
  composerAnatomy as anatomy,
  opacity,
  replyAnatomy,
  space,
  text,
} from "../theme";
import { IconButton } from "../ui/button";
import { DictationOver } from "../ui/dictation";
import { emojiText } from "../ui/emoji";
import { Face } from "../ui/face";
import { menuParts } from "../ui/menu";
import { COMPOSER_QUIET_INK } from "../ui/on-wash";

/** Why the last send didn't go, and the press that puts it right. */
type ComposerError = {
  line: string;
  fix: { words: string; onPress: () => void } | null;
};

/** What waits over the field. A card waits inside the box instead (#8187). */
type StripTarget = Exclude<ComposerTarget, { kind: "card" }>;

/**
 * What is read over the box: why a send failed, the message replied to,
 * changed or forwarded, and why Send waits, in the model's order. On a solid
 * card, since the messages pass under the composer (the glass rule, #6445).
 */
export function ComposerOver({
  model,
  error,
  target,
  askLines,
  targetWaits,
  onRemoveTarget,
  dictated,
}: {
  model: ComposerModel;
  error: ComposerError | null;
  target: ComposerTarget | null;
  /** Under an answer waiting to be posted: who will see what. */
  askLines: readonly string[];
  /** Its own send is out, so its remove waits. */
  targetWaits: boolean;
  onRemoveTarget: () => void;
  dictated: ComponentProps<typeof DictationOver>;
}) {
  const over = model.parts.filter((part) => part !== "box");
  if (over.length === 0) return null;
  const parts = {
    drop: null,
    error: error ? (
      <Text
        key="error"
        testID="composer-error"
        accessibilityRole="alert"
        style={styles.error}
      >
        {error.line}
        {error.fix ? (
          <Text
            accessibilityRole="button"
            onPress={error.fix.onPress}
            style={styles.retry}
          >
            {"  "}
            {error.fix.words}
          </Text>
        ) : null}
      </Text>
    ) : null,
    target:
      target && target.kind !== "card" ? (
        <TargetStrip
          key="target"
          target={target}
          askLines={askLines}
          waits={targetWaits}
          onRemove={onRemoveTarget}
        />
      ) : null,
    dictated: <DictationOver key="dictated" {...dictated} />,
    status: (
      <Text
        key="status"
        testID="composer-status"
        accessibilityRole="alert"
        style={styles.hold}
      >
        {model.status.join("\n")}
      </Text>
    ),
  };
  return (
    <View style={[menuParts.surface, styles.over]} testID="composer-over">
      {over.map((part) => parts[part])}
    </View>
  );
}

/** The message being replied to, changed or forwarded, with its remove. */
function TargetStrip({
  target,
  askLines,
  waits,
  onRemove,
}: {
  target: StripTarget;
  askLines: readonly string[];
  waits: boolean;
  onRemove: () => void;
}) {
  return (
    <View style={styles.target} testID="composer-target">
      <View style={styles.targetWords}>
        {/* A reply's author as its quote will draw them (#8205): their
          small face, and their name in their role's colour. */}
        {target.kind === "reply" && target.author ? (
          <View style={styles.targetAuthor}>
            <Text style={styles.targetTitle}>{COMPOSER_WORDS.replyingTo}</Text>
            <Face
              size="tiny"
              name={target.name}
              src={target.author.src}
              tint={target.author.tint}
            />
            <Text
              numberOfLines={1}
              style={[
                styles.targetName,
                styles.targetAuthorName,
                target.author.roleColor
                  ? { color: target.author.roleColor }
                  : null,
              ]}
            >
              {emojiText(target.name, "meta")}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={1} style={styles.targetTitle}>
            {target.kind === "edit" ? (
              COMPOSER_WORDS.editing
            ) : target.kind === "ask" ? (
              <>
                {`${ASK_MENTION_NAME} · `}
                <Text style={styles.targetName}>{target.question}</Text>
              </>
            ) : target.name === null ? (
              COMPOSER_WORDS.forwarding
            ) : (
              <>
                {target.kind === "reply"
                  ? COMPOSER_WORDS.replyingTo
                  : COMPOSER_WORDS.forwardingFrom}{" "}
                <Text style={styles.targetName}>
                  {emojiText(target.name, "meta")}
                </Text>
              </>
            )}
          </Text>
        )}
        {target.kind !== "edit" ? (
          <Text numberOfLines={1} style={styles.targetLine}>
            {emojiText(target.text, "meta")}
          </Text>
        ) : null}
        {target.kind === "ask"
          ? askLines.map((line) => (
              <Text key={line} style={styles.targetAskLine}>
                {line}
              </Text>
            ))
          : null}
      </View>
      {/* While a forward is on its way its remove waits: dimmed, out of
          a touch's and a screen reader's reach, and deaf to a press
          that gets through anyway. */}
      <View
        style={waits && styles.waiting}
        pointerEvents={waits ? "none" : "auto"}
        accessibilityElementsHidden={waits}
        importantForAccessibility={waits ? "no-hide-descendants" : "auto"}
      >
        <IconButton
          symbol={anatomy.glyph.remove}
          size="base"
          label={
            target.kind === "reply"
              ? COMPOSER_WORDS.stopReplying
              : target.kind === "edit"
                ? COMPOSER_WORDS.stopEditing
                : target.kind === "ask"
                  ? ASK_POST_COPY.cancel
                  : COMPOSER_WORDS.stopForwarding
          }
          onPress={() => {
            if (!waits) onRemove();
          }}
        />
      </View>
    </View>
  );
}

// Every size, gap and colour here is the composer's anatomy
// (`composerAnatomy`), the same values web's stylesheet is written from.
const styles = StyleSheet.create({
  over: { gap: anatomy.lines, paddingHorizontal: space[2.5] },
  error: { ...text("small"), color: color.bad },
  retry: { ...text("small", "semibold"), color: color.text },
  hold: { ...text("small"), color: color.textMuted },
  // The waiting message: a line down its side, as a quote (web's strip).
  target: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    paddingLeft: space[1.5],
  },
  targetWords: {
    flex: 1,
    borderLeftWidth: 2,
    borderLeftColor: color.lineStrong,
    paddingLeft: space[2],
  },
  targetTitle: { ...text("meta"), color: color.textMuted },
  targetName: { ...text("meta", "semibold"), color: color.text },
  targetAuthor: {
    flexDirection: "row",
    alignItems: "center",
    gap: replyAnatomy.gap,
  },
  targetAuthorName: { flexShrink: 1 },
  targetLine: { ...text("meta"), color: COMPOSER_QUIET_INK },
  targetAskLine: { ...text("meta"), color: color.text, marginTop: space[1] },
  waiting: { opacity: opacity.disabled },
});
