import { StyleSheet, Text, View } from "react-native";
import { COPY_STATE_WORDS } from "@repo/hooks/use-copy-state";
import type { FoundFlow } from "@repo/hooks/use-found-flow";
import { START_WORDS } from "@repo/validation";
import { color, radius, size, space, text } from "@repo/theme/phone";
import { Button } from "@repo/ui/phone/button";
import { Field, TextArea } from "@repo/ui/phone/field";
import { Aside, Stage } from "../stage";
import { Later, Says } from "../words";
import { LinkPicture } from "./link-picture";

/**
 * Inviting the members: what the founder says, already written, the link as it
 * will look where it is sent, and the phone's own share sheet to send it with.
 */
export function ShareStep({ flow }: { flow: FoundFlow }) {
  const { copied } = flow;
  return (
    <Stage
      step="share"
      label={START_WORDS.inviteMembers}
      view={flow.house}
      back={flow.back}
    >
      <Says title={START_WORDS.inviteMembers} />
      <Field label={START_WORDS.messageLabel}>
        <TextArea
          value={flow.message}
          // Its names are all spelled their own way. An iPhone stops underlining
          // them for the one, and Android only for the other.
          spellCheck={false}
          autoCorrect={false}
          onChangeText={flow.typeMessage}
        />
      </Field>
      <Aside>
        <View style={styles.card}>
          <View style={styles.picture}>
            <LinkPicture house={flow.outside} />
          </View>
          <View style={styles.words}>
            <Text style={styles.invited}>
              {flow.from
                ? START_WORDS.invited(flow.from, flow.name)
                : START_WORDS.invitedBy(flow.name)}
            </Text>
            <Text style={styles.site}>{START_WORDS.site}</Text>
          </View>
        </View>
      </Aside>
      <Button
        wide
        variant="main"
        label={START_WORDS.shareLink}
        unmet={flow.hasLink ? null : START_WORDS.linkNotReady}
        pending={flow.sharing}
        onPress={flow.share}
      />
      <Aside>
        <Later
          label={
            copied === "copied"
              ? START_WORDS.copied
              : copied === "failed"
                ? COPY_STATE_WORDS.failed
                : START_WORDS.copyLink
          }
          track={START_WORDS.copyLink}
          held={!flow.hasLink}
          onPress={flow.copy}
        />
      </Aside>
    </Stage>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    overflow: "hidden",
    borderRadius: radius.pane,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.raised,
  },
  picture: { width: size.linkPicture, minHeight: size.linkPicture },
  words: {
    flex: 1,
    justifyContent: "center",
    gap: space[0.5],
    paddingVertical: space[2.5],
    paddingHorizontal: space[3.5],
  },
  invited: { ...text("label", "semibold"), color: color.text },
  site: { ...text("small"), color: color.textFaint },
});
