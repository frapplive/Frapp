import { Pressable, StyleSheet, Text, View } from "react-native";
import {
  FIND_KINDS,
  type FindFlow,
  type TypedStep,
} from "@repo/hooks/use-find-flow";
import { CHAPTER_NAME_MAX_LENGTH, START_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "../../theme";
import { Button } from "../../ui/button";
import { Field, SearchField, TextField } from "../../ui/field";
import { pressState, pressTag } from "../../ui/press-name";
import { touchReach } from "../../ui/touch";
import type { Leaving } from "../leaving";
import { Aside } from "../stage";
import { Refused } from "../words";

/** One search over every chapter Frapp knows. */
export function Search({ flow }: { flow: FindFlow }) {
  return (
    <SearchField
      value={flow.query}
      onChange={flow.typeQuery}
      label={START_WORDS.findTitle}
      placeholder={START_WORDS.search}
    />
  );
}

/** An invite link, or a whole message with one in it. */
export function LinkField({
  flow,
}: {
  flow: Pick<
    FindFlow,
    "link" | "typeLink" | "linkError" | "openLink" | "member"
  >;
}) {
  return (
    <>
      <Field label={START_WORDS.linkLabel} wrong={flow.linkError}>
        <TextField
          value={flow.link}
          // A member lands here, with their invites over it: nothing is typed
          // until they mean to.
          autoFocus={!flow.member}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
          placeholder={START_WORDS.linkHint}
          returnKeyType="go"
          submitBehavior="submit"
          onChangeText={flow.typeLink}
          onSubmitEditing={flow.openLink}
        />
      </Field>
      <Refused>{flow.linkError}</Refused>
      <Button
        wide
        variant="main"
        label={START_WORDS.openLink}
        onPress={flow.openLink}
      />
    </>
  );
}

/** One thing typed about a chapter nobody has heard of, and Next. */
export function TypedField({ flow, at }: { flow: FindFlow; at: TypedStep }) {
  const label = START_WORDS[at];
  return (
    <WordsField
      here={flow.step === at}
      label={label}
      hint={at === "chapter" ? START_WORDS.chapterHint : undefined}
      value={flow.typedIn}
      onChange={flow.typeIn}
      unmet={flow.enough ? null : START_WORDS.needed(label)}
      action={START_WORDS.next}
      onAction={flow.next}
    />
  );
}

/** A field, and the button that takes what is in it. */
export function WordsField({
  here,
  label,
  hint,
  value,
  maxLength = CHAPTER_NAME_MAX_LENGTH,
  onChange,
  unmet,
  pending = false,
  action,
  onAction,
}: {
  /**
   * This is the step that is up. The one that is leaving still holds the
   * keyboard for the next, out of sight: what reaches it (a second tap on
   * Next) isn't meant for the next.
   */
  here: boolean;
  label: string;
  hint?: string;
  value: string;
  maxLength?: number;
  onChange: (typed: string) => void;
  unmet: string | null;
  pending?: boolean;
  action: string;
  onAction: () => void;
}) {
  return (
    <>
      <Field label={label}>
        <TextField
          value={here ? value : ""}
          autoFocus
          autoCapitalize="words"
          autoCorrect={false}
          autoComplete="off"
          maxLength={maxLength}
          placeholder={hint}
          returnKeyType="next"
          // The keyboard stays up for the next field.
          submitBehavior="submit"
          onChangeText={here ? onChange : undefined}
          onSubmitEditing={here ? onAction : undefined}
        />
      </Field>
      <View style={styles.next}>
        <Button
          wide
          variant="main"
          label={action}
          pending={here && pending}
          unmet={here ? unmet : null}
          onPress={onAction}
        />
      </View>
    </>
  );
}

/** What kind of organization it is. A tap is the answer, and goes on. */
export function Kinds({ flow }: { flow: FindFlow }) {
  return (
    <View style={styles.kinds}>
      {FIND_KINDS.map(({ value, label }) => (
        <Pressable
          key={value}
          {...pressTag(label)}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ selected: flow.kind === value }}
          onPress={() => flow.pickKind(value)}
          style={({ pressed }) => [
            styles.kind,
            (pressed || flow.kind === value) && styles.kindOn,
          ]}
        >
          {({ pressed }) => (
            <Text
              style={[
                styles.kindWords,
                (pressed || flow.kind === value) && styles.kindWordsOn,
              ]}
            >
              {label}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

const REACH = touchReach(text("meta").lineHeight as number);

/** "Try another sign-in": signs out, to the ways in. */
export function AnotherSignIn({
  who,
  ask,
  leaving: { busy: held, out },
}: {
  /** Whose account this is. */
  who: string | null;
  /** What the other sign-in is for, where the screen doesn't say. */
  ask: string | null;
  leaving: Leaving;
}) {
  return (
    <Aside>
      <View style={styles.account}>
        {who ? <Text style={styles.quiet}>{who}</Text> : null}
        <View style={styles.another}>
          {ask ? <Text style={styles.quiet}>{ask}</Text> : null}
          <Pressable
            {...pressTag(START_WORDS.otherSignIn, pressState(false, held))}
            accessibilityRole="button"
            accessibilityLabel={START_WORDS.otherSignIn}
            accessibilityState={{ disabled: held }}
            disabled={held}
            hitSlop={REACH}
            onPress={out}
          >
            {({ pressed }) => (
              <Text style={[styles.link, pressed && styles.linkPressed]}>
                {START_WORDS.otherSignIn}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </Aside>
  );
}

const styles = StyleSheet.create({
  // As far from its field as a button under a line for what was refused.
  next: { marginTop: space[1.5] },
  kinds: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    gap: space[2],
  },
  kind: {
    minHeight: size.touch,
    justifyContent: "center",
    paddingHorizontal: space[4],
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: color.controlEdge,
    backgroundColor: color.onHouseButton,
  },
  kindOn: {
    borderColor: color.mainButton,
    backgroundColor: color.mainButton,
  },
  kindWords: { ...text("label", "semibold"), color: color.text },
  kindWordsOn: { color: color.onMainButton },
  account: { alignItems: "center" },
  another: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: space[1],
  },
  quiet: { ...text("meta"), color: color.textFaint, textAlign: "center" },
  link: {
    ...text("meta", "semibold"),
    color: color.text,
    textDecorationLine: "underline",
  },
  linkPressed: { color: color.textMuted },
});
