import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  type TextInput,
  View,
} from "react-native";
import type { MemberAvatarTint } from "@repo/hooks";
import {
  ASK_COPY,
  activeMentionQuery,
  mentionPickerRows,
  mentionRoleHint,
  mentionRoleLine,
  peopleCountLabel,
  reservedMentionName,
  roleColorOrNull,
  spacedMentionNames,
  type MentionCandidate,
  type MentionPick,
  type MentionPickerRow,
} from "@repo/validation";
import { SignetTokens } from "@repo/theme/signet";
import { NAV_GLYPHS } from "@repo/theme/nav-glyphs";
import { FrappCrest } from "@/components/frapp-crest";
import { MemberAvatar } from "@/components/member-avatar";
import { NavGlyph } from "@/components/nav-glyph";
import { useChapterBranding } from "@/lib/chapter-branding";
import { initialsFor } from "@/lib/more/narrow";
import { avatarRadius, tint, typeRole, useFrappTheme } from "@/lib/theme";

/**
 * The `@` list (#3825, #3835): who a field's `@` offers and the list it
 * opens. The composer's, the Forward sheet's comment (#4907) and a scheduled
 * message's edit (#6644), so a mention there is picked the same way a post's
 * is and reaches its member as a `mention_picks` entry rather than through the
 * server's text match.
 */

/** A role as the picker offers it: a subset of `MentionRoleDto`. */
export interface MentionRoleRow {
  role_id: string;
  name: string;
  mentionable: boolean;
  /** `role`, `tier` or `group` (#4076); none from an older API, a role. */
  kind?: string;
  /** A group's kind: `pledge_class`, `class_year` or `major` (#6317). */
  group_kind?: string | null;
  /** Its stored colour, painted when an older API sends no `hue`. */
  color?: string | null;
  /** The colour its row wears, its own or derived (#6744). */
  hue?: string | null;
  /** A role's tier's name (#6744). */
  tier?: string | null;
  /** How many members the mention reaches (#6744). */
  member_count?: number | null;
}

export type PickerEntry = MentionPickerRow<MentionCandidate, MentionRoleRow>;

/** A member entry's pick, as a field's parent sends it beside the text. */
export function mentionPickFor(entry: PickerEntry): MentionPick | null {
  return entry.kind === "member"
    ? { user_id: entry.member.user_id, label: entry.label }
    : null;
}

/** The picker's state, read off the draft and where the caret sits in it. */
export function useMentionPicker(
  inputRef: RefObject<TextInput | null>,
  value: string,
  onChangeText: (next: string) => void,
  candidates: readonly MentionCandidate[] | undefined,
  roles: readonly MentionRoleRow[] | undefined,
  /** Whether Frapp is offered (#4713). */
  ask: boolean,
) {
  const [focused, setFocused] = useState(false);
  const [caret, setCaret] = useState<number | null>(null);
  // The last text the keyboard wrote. The list opens only on text the member
  // is typing, never on text put in the box for them: starting an edit of a
  // message that ends in `@shawn` used to pop the list up over the message the
  // moment Edit was tapped (tester report 2026-11-11), and so did a restored
  // draft. Discord's edit box opens it only once you type. A pick writes text
  // too, and the list should close after one, which this gives for free.
  const [typed, setTyped] = useState<string | null>(null);
  // Anything else that changes the text (a send clearing it, an edit loading,
  // a pick) forgets what was typed, so the same text coming back later, such
  // as the message just sent opening for an edit, is not taken for typing.
  if (typed !== null && value !== typed) setTyped(null);
  // Where the caret goes once a pick's text has reached the input. Set
  // straight away it would land in the old, shorter draft.
  const pendingCaret = useRef<number | null>(null);

  useEffect(() => {
    const target = pendingCaret.current;
    if (target === null || target > value.length) return;
    pendingCaret.current = null;
    inputRef.current?.setSelection?.(target, target);
  }, [inputRef, value]);

  // No selection event yet (a restored draft) reads as a caret at the end.
  const at = Math.min(caret ?? value.length, value.length);
  // The names that hold a space, so a pick inside "@Jane Doe" replaces all of
  // it, not "@Jane" with " Doe" left behind (#3825).
  const spacedNames = useMemo(
    () =>
      spacedMentionNames(
        candidates ?? [],
        (roles ?? []).map((role) => role.name),
      ),
    [candidates, roles],
  );
  // The member is typing in the box right now: the only time either list
  // (`@` here, `+` in `task-mention-picker.tsx`) opens.
  const typing = focused && value === typed;
  const active =
    typing && candidates ? activeMentionQuery(value, at, spacedNames) : null;
  // A filter over one chapter's roster, cheap enough to run every render.
  const suggestions: PickerEntry[] =
    active && candidates
      ? mentionPickerRows(candidates, roles ?? [], active.query, { ask })
      : [];

  // Writes a pick's text into the draft and puts the caret after it, once
  // that text has reached the input. Shared by the `@` and `+` lists.
  const write = (next: string, nextCaret: number) => {
    setCaret(nextCaret);
    if (next === value) {
      // Nothing to send to the input, so no render will run the effect.
      inputRef.current?.setSelection?.(nextCaret, nextCaret);
      return;
    }
    pendingCaret.current = nextCaret;
    onChangeText(next);
  };

  const pick = (label: string) => {
    if (!active) return;
    // The whole handle goes, the part after the caret too: a caret dropped
    // into a finished `@JaneDoe` reopens the list, and keeping its tail would
    // write `@JaneDoe Doe`.
    const after = value.slice(active.end);
    // One space after the handle, reusing one already there, as web's does.
    const spaced = after.startsWith(" ");
    const inserted = `@${label}${spaced ? "" : " "}`;
    const next = value.slice(0, active.start) + inserted + after;
    write(next, active.start + inserted.length + (spaced ? 1 : 0));
  };

  return {
    open: active !== null,
    suggestions,
    pick,
    /**
     * Where the caret sits while the member is typing (focused, on text the
     * keyboard wrote), else `null`: what the `+` list reads.
     */
    typingCaret: typing ? at : null,
    write,
    onChangeText: (next: string) => {
      setTyped(next);
      onChangeText(next);
    },
    onSelectionChange: (event: {
      nativeEvent: { selection: { start: number; end: number } };
    }) => {
      const { start, end } = event.nativeEvent.selection;
      // A range selected is not a caret in a handle.
      setCaret(start === end ? end : -1);
    },
    onFocus: () => setFocused(true),
    onBlur: () => setFocused(false),
  };
}

/**
 * The member list `@` opens, between the staged strips and the input, so it
 * sits right above where the handle is typed and the keyboard stays up.
 * Each row is a 44pt touch target (components.md §2) with the 24pt avatar
 * (photo, else initials) the channel member list draws; four rows show and the rest scroll.
 * `keyboardShouldPersistTaps` lets the first tap pick, rather than only close
 * the keyboard.
 */
export function MentionPicker({
  suggestions,
  onPick,
  avatarFor,
  avatarTintFor,
  inScrollView = false,
}: {
  suggestions: readonly PickerEntry[];
  avatarFor?: (userId: string) => string | null;
  avatarTintFor?: (userId: string) => MemberAvatarTint;
  onPick: (entry: PickerEntry) => void;
  /**
   * Drawn inside a scroll view the caller owns (the Forward sheet's
   * `BottomSheetScrollView`, #4907), so the rows go in a plain view at full
   * length. A sheet's pan gesture would take a drag on a nested plain
   * `ScrollView` (`spec/ui/mobile/patterns.md` § Bottom sheets).
   */
  inScrollView?: boolean;
}) {
  const { tokens } = useFrappTheme();
  const styles = useMemo(() => createMentionListStyles(tokens), [tokens]);
  const { accent } = useChapterBranding();
  if (suggestions.length === 0) {
    return (
      <View style={styles.mentionList}>
        <Text style={styles.mentionEmpty}>No matching members</Text>
      </View>
    );
  }
  const rows = suggestions.map((entry) => {
    if (entry.kind === "ask") {
      return (
        <Pressable
          key="ask-frapp"
          accessibilityRole="button"
          accessibilityLabel={`${ASK_COPY.name}. ${ASK_COPY.mention_hint}`}
          onPress={() => onPick(entry)}
          style={({ pressed }) => [
            styles.mentionRow,
            pressed ? styles.mentionRowPressed : null,
          ]}
        >
          {/* The crest in the chapter's colour on the chapter's tint, as
                  the + panel's Frapp Intelligence field draws its arrow (`ask-entry.tsx`), so the
                  first row reads as Frapp at a glance (#5476). */}
          <View
            style={[styles.mentionAvatar, { backgroundColor: tint(accent) }]}
            testID="mention-ask-glyph"
          >
            <FrappCrest height={MENTION_ROLE_GLYPH_SIZE} color={accent} />
          </View>
          <Text numberOfLines={1} style={styles.mentionName}>
            {entry.label}
          </Text>
          <Text style={styles.mentionKind}>{ASK_COPY.mention_hint}</Text>
        </Pressable>
      );
    }
    const name =
      entry.kind === "member" ? entry.member.display_name : entry.role.name;
    // A role row's colour (#6744): its own, else the one the API derived.
    // `@everyone` and `@here` are the whole channel, so they stay neutral.
    const hue =
      entry.kind === "role" && reservedMentionName(name) === null
        ? roleColorOrNull(entry.role.hue ?? entry.role.color)
        : null;
    const roleLine = entry.kind === "role" ? mentionRoleLine(entry.role) : null;
    return (
      <Pressable
        key={
          entry.kind === "member"
            ? entry.member.user_id
            : `role:${entry.role.role_id}`
        }
        accessibilityRole="button"
        accessibilityLabel={
          entry.kind === "member"
            ? `Mention ${name}`
            : reservedMentionName(name) !== null
              ? `Mention @${name}. ${mentionRoleHint(name)}`
              : `Mention everyone in the ${name} ${mentionRoleHint(name, entry.role.kind, entry.role.group_kind).toLowerCase()}${typeof entry.role.member_count === "number" ? `, ${peopleCountLabel(entry.role.member_count)}` : ""}`
        }
        onPress={() => onPick(entry)}
        style={({ pressed }) => [
          styles.mentionRow,
          pressed ? styles.mentionRowPressed : null,
        ]}
      >
        {entry.kind === "member" ? (
          <MemberAvatar
            uri={avatarFor?.(entry.member.user_id) ?? null}
            initials={initialsFor(name)}
            size={MENTION_AVATAR_SIZE}
            tint={avatarTintFor?.(entry.member.user_id) ?? null}
            style={styles.mentionAvatar}
            textStyle={styles.mentionAvatarText}
          />
        ) : (
          // A role has no face: the Roles nav glyph, as web's row and the
          // web sidebar draw it, in the role's colour so roles read apart
          // (#6744, Winston 2026-12-03; was neutral, components.md § A row that
          // mentions you). Never the accent.
          <View style={styles.mentionAvatar} testID="mention-role-glyph">
            <NavGlyph
              paths={NAV_GLYPHS.roles}
              color={hue ?? styles.mentionAvatarText.color}
              size={MENTION_ROLE_GLYPH_SIZE}
            />
          </View>
        )}
        {roleLine !== null ? (
          // The name, and under it who the mention notifies (#6744), as
          // web's row says it.
          <View style={styles.mentionText}>
            <Text numberOfLines={1} style={styles.mentionName}>
              {name}
            </Text>
            <Text numberOfLines={1} style={styles.mentionLine}>
              {roleLine}
            </Text>
          </View>
        ) : (
          <Text numberOfLines={1} style={styles.mentionName}>
            {name}
          </Text>
        )}
      </Pressable>
    );
  });
  if (inScrollView) {
    return (
      <View
        accessibilityLabel="Members and roles to mention"
        style={styles.mentionList}
      >
        {rows}
      </View>
    );
  }
  return (
    <ScrollView
      accessibilityLabel="Members and roles to mention"
      keyboardShouldPersistTaps="always"
      style={[styles.mentionList, styles.mentionListScroll]}
    >
      {rows}
    </ScrollView>
  );
}

/** The leading slot of a row, the `@` list's avatar and the `+` list's mark. */
export const MENTION_AVATAR_SIZE = 24;
/** A row's glyph inside its 24pt tile: a role's, or Frapp's crest. */
const MENTION_ROLE_GLYPH_SIZE = 14;
const MENTION_ROWS_SHOWN = 4;

/**
 * The list's look, shared by the `@` list and the `+` task list
 * (`task-mention-picker.tsx`), so the two read as one control.
 */
export function createMentionListStyles(tokens: SignetTokens) {
  return StyleSheet.create({
    // The composer's surface recipe, so the list reads as part of the field
    // it opens over rather than a floating card over the thread.
    mentionList: {
      borderRadius: tokens.radius.control,
      borderWidth: 1,
      borderColor: tokens.color.border.hairline,
      backgroundColor: tokens.color.surface.surface1,
      paddingVertical: tokens.spacing.xs,
    },
    mentionListScroll: {
      maxHeight:
        MENTION_ROWS_SHOWN * tokens.touch.minimum + 2 * tokens.spacing.xs,
    },
    mentionRow: {
      minHeight: tokens.touch.minimum,
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingHorizontal: tokens.spacing.sm,
    },
    mentionRowPressed: {
      backgroundColor: tokens.color.surface.popover,
    },
    mentionAvatar: {
      width: MENTION_AVATAR_SIZE,
      height: MENTION_AVATAR_SIZE,
      borderRadius: avatarRadius(MENTION_AVATAR_SIZE),
      backgroundColor: tokens.color.surface.popover,
      alignItems: "center",
      justifyContent: "center",
    },
    mentionAvatarText: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    mentionName: {
      ...typeRole(tokens.typography.role.label),
      color: tokens.color.text.foreground,
      flexShrink: 1,
    },
    // A role row's name over its line (#6744).
    mentionText: {
      flexShrink: 1,
      flexGrow: 1,
    },
    mentionLine: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
    },
    // What picking Frapp does, at the end of its row.
    mentionKind: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.mutedForeground,
      marginLeft: "auto",
    },
    mentionEmpty: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      paddingHorizontal: tokens.spacing.sm,
      paddingVertical: tokens.spacing.xs,
    },
  });
}
