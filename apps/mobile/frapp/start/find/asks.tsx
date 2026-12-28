import { StyleSheet, Text, View } from "react-native";
import {
  FIND_KINDS,
  type FindFlow,
  type TypedStep,
} from "@repo/hooks/use-find-flow";
import { CHAPTER_NAME_MAX_LENGTH, START_WORDS } from "@repo/validation";
import { color, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Field, SearchField, TextField } from "@repo/ui/phone/field";
import { Later } from "@repo/ui/phone/start-later";
import { LinkButton } from "@repo/ui/phone/link-button";
import { clearFailure, errorToast } from "@repo/ui/phone/toast";
import type { Leaving } from "../leaving";
import { PasteButton } from "../../ui/paste-button";
import { Picks } from "../picks";
import { Aside } from "../stage";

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

/**
 * The ways in that aren't searching. Paste stands beside the invite it is for:
 * someone who installed Frapp from an invite has its link on their clipboard
 * (#8844).
 */
export function OtherWays({ flow }: { flow: FindFlow }) {
  return (
    <Aside>
      <View>
        <View style={styles.invite}>
          <Later
            strong
            label={START_WORDS.haveLink}
            onPress={() => {
              clearFailure(PASTE);
              flow.paste();
            }}
          />
          <PasteInvite
            flow={flow}
            onWrong={() =>
              errorToast({ line: START_WORDS.badLink, track: PASTE })
            }
          />
        </View>
        <Later
          strong
          label={START_WORDS.startCouncil}
          onPress={flow.startCouncil}
        />
      </View>
    </Aside>
  );
}

/** What a paste that came to nothing is said under. */
const PASTE = "start: paste";

/** Paste, straight into the invite that was copied. */
function PasteInvite({
  flow,
  onWrong,
}: {
  flow: Pick<FindFlow, "openPasted" | "pasteFailed">;
  /** Says that it wasn't an invite, where there is no field to say it. */
  onWrong?: () => void;
}) {
  return (
    <PasteButton
      onPaste={(words) => {
        // What the last try came to is over.
        clearFailure(PASTE);
        if (!flow.openPasted(words)) onWrong?.();
      }}
      onFail={() => {
        flow.pasteFailed();
        errorToast({ line: START_WORDS.pasteFailed, track: PASTE });
      }}
    />
  );
}

/** An invite link, or a whole message with one in it. */
export function LinkField({
  flow,
}: {
  flow: Pick<
    FindFlow,
    | "link"
    | "typeLink"
    | "linkError"
    | "openLink"
    | "openPasted"
    | "pasteFailed"
    | "member"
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
      <View style={styles.open}>
        <PasteInvite flow={flow} />
        <View style={styles.opens}>
          <Button
            wide
            variant="main"
            label={START_WORDS.openLink}
            onPress={flow.openLink}
          />
        </View>
      </View>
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
      track="find-flow: next"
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
  track,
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
  /** What a press on it is recorded as. */
  track: string;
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
          track={track}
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
    <Picks options={FIND_KINDS} picked={flow.kind} onPick={flow.pickKind} />
  );
}

/** "Try another sign-in": signs out, to the ways in. */
export function AnotherSignIn({
  who,
  ask,
  leaving: { busy, out },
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
          <LinkButton
            tone="words"
            underlined
            size="meta"
            label={START_WORDS.otherSignIn}
            pending={busy}
            onPress={out}
          />
        </View>
      </View>
    </Aside>
  );
}

const styles = StyleSheet.create({
  // As far from its field as a button under a line for what was refused.
  next: { marginTop: space[1.5] },
  invite: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    columnGap: space[2],
  },
  open: { flexDirection: "row", alignItems: "center", gap: space[2] },
  opens: { flex: 1 },
  account: { alignItems: "center" },
  another: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    columnGap: space[1],
  },
  quiet: { ...text("meta"), color: color.textFaint, textAlign: "center" },
});
