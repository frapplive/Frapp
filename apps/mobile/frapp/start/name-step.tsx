import { type ReactNode, useRef } from "react";
import { StyleSheet, Text, type TextInput, View } from "react-native";
import { pingOf, yourFrame } from "@repo/hooks/start-house";
import type { NameStepState } from "@repo/hooks/use-name-step";
import type { HouseLook, HouseView, HouseYou } from "@repo/house-scene/view";
import {
  DISPLAY_NAME_MAX_LENGTH,
  REAL_NAME_COPY,
  START_WORDS,
} from "@repo/validation";
import { font, opacity, radius, space } from "../theme";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { useFailureToast } from "../ui/failure-toast";
import { Field, TextField } from "../ui/field";
import type { MenuEntry } from "../ui/menu";
import type { HeldPhoto } from "./held-photo";
import { Aside, Stage } from "./stage";
import { Later, Refused, Says, TermsLine } from "./words";

/**
 * Who you are, with your own frame over the fire filling in as you type
 * (`useNameStep`): the last thing asked before a chapter is made or joined,
 * so its button does that. A name that is theirs already isn't asked for
 * again: the step is their name, and the button.
 */
export function NameStep({
  named,
  photo = null,
  room,
  look = "you",
  waiting = false,
  action,
  doing = false,
  onAction,
  more,
  unmet = null,
  agrees = false,
  back = null,
  menu,
}: {
  named: NameStepState;
  /** Your picture. A council's founder isn't asked for one. */
  photo?: HeldPhoto | null;
  /** The room this is in, with your frame in it. */
  room: (you: HouseYou) => HouseView;
  /** What of it fills in as you type. */
  look?: HouseLook;
  /** An invite's: the chapter is "Waiting on @you", and so is the frame. */
  waiting?: boolean;
  /** What the button does. */
  action: string;
  /** It is being done. */
  doing?: boolean;
  onAction: () => void;
  /** What else is asked, under the name. */
  more?: ReactNode;
  /** Why it can't be done yet, once there is a name. */
  unmet?: string | null;
  /** The button agrees to the Terms, which stand beside it. */
  agrees?: boolean;
  back?: (() => void) | null;
  /** The account's menu, where there is no other way out of it. */
  menu?: readonly MenuEntry[];
}) {
  const last = useRef<TextInput>(null);
  const { asks, name, ready, keepOld } = named;
  useFailureToast(named.failure, {
    track: "name-step: failed",
    retry: named.readAgain ?? onAction,
  });
  const press = () => {
    if (ready && !unmet && !doing) onAction();
  };
  const view = room(
    yourFrame({ ...name, photo: photo?.print ?? named.photo }, waiting),
  );
  const title = asks || !named.shown ? START_WORDS.nameTitle : named.shown;
  const hasPhoto = photo?.picked || named.photo !== null;

  return (
    <Stage
      step="name"
      label={
        waiting ? `${START_WORDS.waitingOn}${START_WORDS.you}` : String(title)
      }
      view={{ ...view, look }}
      back={doing ? null : back}
      menu={menu}
    >
      <Says title={waiting ? <WaitingOnYou accent={view.accent} /> : title} />
      {asks ? (
        <View style={styles.boxes}>
          <Box label={REAL_NAME_COPY.firstLabel} wrong={named.lineFor("first")}>
            <TextField
              value={name.first}
              disabled={!named.known || doing}
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              autoComplete="given-name"
              autoCapitalize="words"
              autoCorrect={false}
              textContentType="givenName"
              returnKeyType="next"
              submitBehavior="submit"
              onChangeText={(next) => named.type("first", next)}
              onBlur={() => named.leaveBox("first")}
              onSubmitEditing={() => last.current?.focus()}
            />
          </Box>
          <Box label={REAL_NAME_COPY.lastLabel} wrong={named.lineFor("last")}>
            <TextField
              ref={last}
              value={name.last}
              disabled={!named.known || doing}
              maxLength={DISPLAY_NAME_MAX_LENGTH}
              autoComplete="family-name"
              autoCapitalize="words"
              autoCorrect={false}
              textContentType="familyName"
              returnKeyType="done"
              onChangeText={(next) => named.type("last", next)}
              onBlur={() => named.leaveBox("last")}
              onSubmitEditing={press}
            />
          </Box>
        </View>
      ) : null}
      {asks ? (
        <Refused>{named.lineFor("first") ?? named.lineFor("last")}</Refused>
      ) : null}
      {keepOld ? (
        <Aside>
          <View
            style={!keepOld.offered && styles.notYet}
            pointerEvents={keepOld.offered ? "auto" : "none"}
            accessibilityElementsHidden={!keepOld.offered}
            importantForAccessibility={
              keepOld.offered ? "auto" : "no-hide-descendants"
            }
          >
            <Checkbox
              track="name-step: keep old name"
              checked={keepOld.checked}
              onCheckedChange={keepOld.set}
              disabled={doing}
            >
              {keepOld.label}
            </Checkbox>
          </View>
        </Aside>
      ) : null}
      {more}
      <Button
        wide
        variant="main"
        track="name-step: go on"
        label={action}
        pending={doing}
        unmet={ready ? unmet : REAL_NAME_COPY.unmetWord}
        onPress={press}
      />
      {photo ? (
        <Aside>
          <Later
            label={hasPhoto ? START_WORDS.changePhoto : START_WORDS.addPhoto}
            held={photo.picking || doing}
            onPress={() => void photo.pick()}
          />
        </Aside>
      ) : null}
      {agrees ? <TermsLine /> : null}
    </Stage>
  );
}

function Box({ children, ...field }: Parameters<typeof Field>[0]) {
  return (
    <View style={styles.box}>
      <Field {...field}>{children}</Field>
    </View>
  );
}

/** "Waiting on @you", the reader drawn as a chat draws a ping of them. */
function WaitingOnYou({ accent }: { accent: string }) {
  const ping = pingOf(accent);
  return (
    <>
      {START_WORDS.waitingOn}
      <Text
        style={[styles.ping, { color: ping.ink, backgroundColor: ping.tint }]}
      >
        {START_WORDS.you}
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  boxes: { flexDirection: "row", alignItems: "flex-start", gap: space[2] },
  box: { flex: 1 },
  // Its place is kept, so the boxes stay where they are being typed in.
  notYet: { opacity: opacity.hidden },
  ping: { fontFamily: font.semibold, borderRadius: radius.chip },
});
