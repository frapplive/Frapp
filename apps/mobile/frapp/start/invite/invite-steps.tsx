import type { ReactNode } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import type { InviteCardWords, InviteFlow } from "@repo/hooks/use-invite-flow";
import { START_WORDS } from "@repo/validation";
import { color, size, space, text } from "@repo/theme/phone";
import { Button } from "../../ui/button";
import { Face } from "../../ui/face";
import { LinkField } from "../find/asks";
import { Stage } from "../stage";
import { Later, Says } from "../words";

/** The narrowest phones, where the ways in need the room under the words. */
const NARROW = 350;

/**
 * An invite, said over the ways in or the way through the door: whose it is,
 * with their face, and what is inside.
 */
export function Invited({ card }: { card: InviteCardWords }) {
  const narrow = useWindowDimensions().width <= NARROW;
  const { sharer, school } = card;
  return (
    <View style={[styles.invited, narrow && styles.invitedClose]}>
      <View style={styles.from}>
        {sharer ? (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Face name={sharer.name} src={sharer.photo} size="medium" />
          </View>
        ) : null}
        <View style={styles.fromWords}>
          {sharer ? (
            <Text style={styles.small} numberOfLines={1}>
              <Text style={styles.sharer}>{sharer.name}</Text>
              {sharer.title ? START_WORDS.sharerTitle(sharer.title) : null}
            </Text>
          ) : null}
          <Text
            style={[styles.small, !sharer && styles.alone]}
            numberOfLines={sharer ? 1 : 2}
          >
            {school}
          </Text>
        </View>
      </View>
      <Says title={card.title} line={card.line} />
    </View>
  );
}

/** Signed in before the link was opened: the invite, and through its door. */
export function DoorStep({
  flow,
  card,
  email,
}: {
  flow: InviteFlow;
  card: InviteCardWords;
  /** The account that would go in. */
  email: string | null;
}) {
  return (
    <Stage step="door" label={card.title} view={flow.street} back={flow.back}>
      <Invited card={card} />
      <Button
        wide
        variant="main"
        label={START_WORDS.continue}
        onPress={flow.goIn}
      />
      {email ? (
        <Later
          label={START_WORDS.notYou(email)}
          track="invite-flow: not this account"
          held={flow.doing}
          onPress={flow.signInAnotherWay}
        />
      ) : null}
      {flow.findAnother ? (
        <Later label={START_WORDS.findAnother} onPress={flow.findAnother} />
      ) : null}
    </Stage>
  );
}

/**
 * What an invite comes to when there is nobody to let in: a title, a line, the
 * one thing to do about it and the quiet way out.
 */
export function InviteAnswer({
  flow,
  step,
  brand,
  title,
  line,
  children,
}: {
  flow: InviteFlow;
  step: string;
  /** Frapp's name over it, for someone who hasn't signed in. */
  brand: boolean;
  title: string;
  line?: string | null;
  children: ReactNode;
}) {
  return (
    <Stage
      step={step}
      label={title}
      view={flow.street}
      brand={brand}
      back={flow.back}
    >
      <Says title={title} line={line} />
      {children}
    </Stage>
  );
}

/** Another link, pasted at the door of the one that doesn't work. */
export function PasteStep({ flow }: { flow: InviteFlow }) {
  return (
    <Stage
      step="paste"
      label={START_WORDS.pasteLink}
      view={flow.street}
      typed
      back={flow.back}
    >
      <LinkField flow={{ ...flow, member: false }} />
    </Stage>
  );
}

const styles = StyleSheet.create({
  // Its words stand as one block, further from what is pressed under them.
  invited: { gap: space[3], paddingBottom: space[1] },
  invitedClose: { paddingBottom: 0 },
  from: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: space[2.5],
  },
  fromWords: { flexShrink: 1 },
  small: { ...text("meta"), color: color.textMuted },
  sharer: { ...text("meta", "semibold"), color: color.text },
  alone: { maxWidth: size.pickerList, textAlign: "center" },
});
