import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { SignetTokens } from "@repo/theme/signet";
import { LeadTile } from "@/components/lead-tile";
import { typeRole, useFrappTheme } from "@/lib/theme";

/**
 * A screen with nothing in it yet, said by what will be there (#5574, Paul's
 * "Design for a little info and a lot"): the place's glyph on a tile in its
 * hue, what will show up, and the one action that starts it. Messages,
 * Notifications and Search draw it where their first row would go, in place
 * of the one grey sentence each drew on black.
 *
 * It is a page element, not a card: `rulebook.md` § States keeps the card for
 * errors (`state-block.tsx` `ErrorState`), and an empty screen keeps its real
 * layout, so the block sits left-aligned in the list's column with the search
 * field or the header still above it. Slack's empty DM list, GitHub's empty
 * inbox and iOS Mail's empty mailbox each say what lands there in the same
 * shape: a mark, a short title, a line, and at most one button.
 *
 * A done state or a search miss is still one `InlineNote` line, not this: a
 * miss is about the words typed, not about the place.
 *
 * The tile is `LeadTile` at its two-line size, so the hue is painted the way
 * every place tile on the phone is (`lib/more/destination-hue.ts`). The
 * action is sized to its label (rulebook § 7) and drawn in the neutral
 * secondary geometry the error card's retry uses: the header keeps the
 * screen's primary create, and this is the same verb a step nearer the thumb.
 */
export function PlaceEmptyState({
  hue,
  glyph,
  title,
  body,
  action,
  testID,
}: {
  /** The place's hue (`EMPTY_STATE_HUE`), never the chapter accent. */
  hue: string;
  /** Draws the place's glyph in the colour it is handed. */
  glyph: (color: string) => ReactNode;
  /** What will show up here, in a few words. */
  title: string;
  /** One line on where it comes from. */
  body?: string;
  /** The one action that starts it (New message). */
  action?: { label: string; onPress: () => void; hint?: string };
  testID?: string;
}) {
  const { tokens } = useFrappTheme();
  const styles = createStyles(tokens);
  return (
    <View style={styles.block} testID={testID}>
      <LeadTile size="lead" hue={hue}>
        {glyph(hue)}
      </LeadTile>
      <View style={styles.text}>
        <Text accessibilityRole="header" style={styles.title}>
          {title}
        </Text>
        {body ? <Text style={styles.body}>{body}</Text> : null}
      </View>
      {action ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityHint={action.hint}
          hitSlop={tokens.spacing.sm}
          onPress={action.onPress}
          style={({ pressed }) => [
            styles.button,
            pressed ? styles.pressed : null,
          ]}
        >
          <Text style={styles.buttonText}>{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function createStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    block: {
      alignItems: "flex-start",
      gap: tokens.spacing.md,
      paddingVertical: tokens.spacing.md,
    },
    text: {
      gap: tokens.spacing.xs,
    },
    title: {
      ...typeRole(tokens.typography.role.title),
      color: tokens.color.text.foreground,
    },
    body: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.mutedForeground,
    },
    // Sized to its label, as `ErrorState`'s retry.
    button: {
      minHeight: tokens.touch.minimum,
      justifyContent: "center",
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      borderColor: tokens.color.border.input,
      paddingHorizontal: tokens.spacing.lg,
    },
    buttonText: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
    },
    pressed: {
      opacity: 0.7,
    },
  });
}
