import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { ComposerHold } from "@repo/chat-core/composer-hold";
import type {
  ComposerBoxPart,
  ComposerModel,
} from "@repo/chat-core/composer-model";
import { color, composerAnatomy, size, space, text } from "@repo/theme/phone";
import { DropFoot } from "../ui/drop-foot";
import { Symbol, type SymbolName } from "../ui/symbol";

/**
 * The composer's box: the phone's bar, holding the words (`DropFoot`). The
 * model says which parts are in it. While dictation listens the X is in
 * Back's place, the voice in the well, and the words heard stand over them.
 *
 * What waits to be sent (#8179, #8187, #8755), and everything said about it,
 * sits over the words in places of its own, so it comes and goes without
 * moving the field.
 */
export function ComposerBox({
  model,
  parts,
  over,
}: {
  model: ComposerModel;
  /** Each part the model may name, keyed by its name. */
  parts: Record<ComposerBoxPart, ReactNode>;
  /** What stands over the words. */
  over: ReactNode;
}) {
  const has = (part: ComposerBoxPart) => model.box.includes(part);
  // Listening, or tidying what was heard.
  const dictating = has("cancel");
  return (
    <DropFoot
      testID="composer"
      over={
        <>
          {over}
          {dictating ? parts.heard : null}
        </>
      }
      start={dictating ? parts.cancel : undefined}
      lead={has("plus") ? parts.plus : null}
      tail={has("mic") ? parts.mic : null}
      after={
        has("stop") || has("send") ? (
          <>
            {has("stop") ? parts.stop : null}
            {has("send") ? parts.send : null}
          </>
        ) : null
      }
    >
      {has("level") ? parts.level : dictating ? null : parts.field}
    </DropFoot>
  );
}

/** What stands in the well where nothing can be written: a symbol and why. */
function InPlaceOfWords({
  symbol,
  label,
  children,
}: {
  symbol: SymbolName;
  label?: string;
  children: ReactNode;
}) {
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={label}
      style={styles.why}
      testID="composer-why"
    >
      <Symbol name={symbol} size="small" tint={color.textMuted} />
      {children}
    </View>
  );
}

/**
 * The foot where the member can't post (a read-only channel, the audit log, a
 * thread they can't reply in): the same bar with the reason in the words'
 * place, and the way back beside it (#7626, #7834). `over` is what stands
 * over it all the same: what they scheduled before.
 */
export function ComposerRefusal({
  line,
  over,
}: {
  line: string;
  over?: ReactNode;
}) {
  return (
    <DropFoot over={over}>
      <InPlaceOfWords symbol="lock">
        <Text style={styles.words}>{line}</Text>
      </InPlaceOfWords>
    </DropFoot>
  );
}

/**
 * The foot while the member is timed out or muted where they are (#8299,
 * `composerHold`): what holds it and how long is left, and no plus or Send.
 * The draft stays with the screen, so it is back in the box when this goes.
 * Web's is `ComposerHeld` in its `composer-held.tsx`.
 */
export function ComposerHeld({
  hold,
  over,
}: {
  hold: ComposerHold;
  over?: ReactNode;
}) {
  return (
    <DropFoot over={over}>
      <InPlaceOfWords
        symbol={hold.kind === "timeout" ? "time" : "mute"}
        label={hold.label}
      >
        <Text style={styles.words}>{hold.title}</Text>
        {hold.detail ? <Text style={styles.left}>{hold.detail}</Text> : null}
      </InPlaceOfWords>
    </DropFoot>
  );
}

const styles = StyleSheet.create({
  why: {
    flex: 1,
    minHeight: size.control,
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
  },
  words: {
    ...text("body"),
    color: color.textMuted,
    flex: 1,
    paddingVertical: composerAnatomy.fieldPad,
  },
  left: {
    ...text("body"),
    color: color.textMuted,
    fontVariant: ["tabular-nums"],
  },
});
