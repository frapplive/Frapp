import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { PresenceStatus } from "@repo/hooks/presence-status";
import { StatusDot } from "@/components/account/status-dot";

/** The dot's diameter for an avatar's size: web's 10pt, larger on a hero face. */
export function presenceDotSize(avatarSize: number): number {
  return avatarSize >= 64 ? 16 : 10;
}

/**
 * How far past the avatar's corner the dot sits (#6349). A 10pt dot flush
 * with a 24pt avatar's corner covers its second initial, so "MW" reads as "M";
 * web's 24px avatars push it 3px out, as Slack and Discord pin theirs. Only a
 * dot that large against its face moves: on the 40pt Directory row and the
 * 56pt profile face the corner is clear already, and pushed out the dot would
 * float off the circle; the You tab's 8pt glyph dot would crowd its tab slot.
 */
export function presenceDotOverhang(
  avatarSize: number,
  dotSize: number,
): number {
  return dotSize / avatarSize >= 0.4 ? 3 : 0;
}

/**
 * A member's avatar with their presence dot on its bottom-right corner
 * (#4633): the phone's one copy of web's `AvatarPresenceDot`
 * (`apps/web/components/members/presence-dot.tsx`), used by the Directory's
 * row, the member profile's title row, the channel member sheet and the You tab.
 *
 * `status: null` draws no dot: the honest answer before chapter presence has
 * synced, never a stand-in Offline. Read it with `usePresenceOf(userId)`
 * (`lib/presence/presence-store.ts`) in the row that draws this, so only that
 * row re-renders when the member's presence changes.
 *
 * The dot's own edge sits on the avatar's bounding corner, the 2pt ring
 * (`StatusDot`'s `ring`, in the surface behind) outside it; where the dot is
 * large against the face (`presenceDotOverhang`) it sits 3pt further out, as
 * web's always does, since every web avatar with a dot is 24 to 32px (#6349).
 * The dot is decorative; whatever renders this names the status.
 *
 * `children` is the avatar itself, so a caller keeps its own photo, tint and
 * dimming.
 */
export function AvatarWithPresence({
  status,
  avatarSize,
  ring,
  dotSize,
  dotTestID,
  style,
  children,
}: {
  status: PresenceStatus | null;
  avatarSize: number;
  /** The surface behind the avatar, painted as the dot's ring. */
  ring: string;
  /**
   * Overrides `presenceDotSize`. Only the You tab sets it: its avatar is a
   * tab glyph, and a 10pt dot would crowd the glyph slot.
   */
  dotSize?: number;
  /** Defaults to `member-presence-<status>`. */
  dotTestID?: string;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const size = dotSize ?? presenceDotSize(avatarSize);
  // The ring is 2pt of padding round the dot, so -2 puts the dot's own edge on
  // the corner and the ring just past it, as web's `ring-2`.
  const inset = -2 - presenceDotOverhang(avatarSize, size);
  return (
    <View style={style}>
      {children}
      {status ? (
        <View
          pointerEvents="none"
          style={[styles.dot, { bottom: inset, right: inset }]}
        >
          <StatusDot
            testID={dotTestID ?? `member-presence-${status}`}
            status={status}
            size={size}
            ring={ring}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  dot: {
    position: "absolute",
  },
});
