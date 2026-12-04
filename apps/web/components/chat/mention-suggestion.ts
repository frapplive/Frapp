import type { SuggestionOptions } from "@tiptap/suggestion";
import { memberAvatarHue } from "@repo/hooks";
import { memberAvatarTint } from "@repo/theme/member-avatar-tint";
import {
  mentionPickerRows,
  reservedMentionName,
  roleColorOrNull,
} from "@repo/validation";
import { MentionList, type MentionSuggestionItem } from "./mention-list";
import { suggestionPopupRender } from "./suggestion-list";

/** Roster shape this module needs — a subset of `MemberRosterEntryDto`. */
export interface MentionRosterEntry {
  user_id: string;
  display_name: string;
  avatar_url: string | null;
  /** The name's role color, which an officer's initials avatar takes (#3860). */
  role_color?: string | null;
}

/** Role shape this module needs — a subset of `MentionRoleDto`. */
export interface MentionRoleEntry {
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

/**
 * The roster and the roles as this popup offers them. Which rows, in what
 * order, and the label each inserts are `mentionPickerRows`'s
 * (`@repo/validation`), shared with mobile's composer so a pick on either
 * client sends the same body; `mentionPickLabel` there says when the label is
 * the name as written and when it is reduced to letters, digits and marks. Roles come after members,
 * at most three, and only the ones the viewer may ping (2026-11-06). `ask`
 * adds Frapp's own row, for a member with Ask in a composer that can ask
 * from where it is (#4713).
 */
function filterMentionEntries(
  roster: readonly MentionRosterEntry[],
  roles: readonly MentionRoleEntry[],
  query: string,
  ask: boolean,
): MentionSuggestionItem[] {
  return mentionPickerRows(roster, roles, query, { ask }).map((entry) =>
    entry.kind === "ask"
      ? {
          kind: "ask",
          id: "ask-frapp",
          label: entry.label,
          displayName: entry.label,
          avatarUrl: null,
          avatarTint: null,
        }
      : entry.kind === "member"
        ? {
            kind: "member",
            id: entry.member.user_id,
            memberId: entry.member.user_id,
            label: entry.label,
            displayName: entry.member.display_name,
            avatarUrl: entry.member.avatar_url,
            avatarTint: memberAvatarTint(
              memberAvatarHue(entry.member.user_id, entry.member.role_color),
            ),
          }
        : {
            kind: "role",
            id: entry.role.role_id,
            label: entry.label,
            displayName: entry.role.name,
            roleKind: entry.role.kind,
            groupKind: entry.role.group_kind,
            // `@everyone` and `@here` are the whole channel, not one role,
            // so they stay neutral.
            hue:
              reservedMentionName(entry.role.name) !== null
                ? null
                : roleColorOrNull(entry.role.hue ?? entry.role.color),
            tier: entry.role.tier ?? null,
            memberCount: entry.role.member_count ?? null,
            avatarUrl: null,
            avatarTint: null,
          },
  );
}

/**
 * Builds the `@`-mention `suggestion` config for `@tiptap/extension-mention`.
 *
 * `rosterRef` (and `rolesRef`, the same way) rather than a plain array: `useEditor`'s extensions are built
 * once at mount (neither the composer nor the inline edit field passes a deps
 * array; both build this through `chatMentionExtension` in `chat-editor.ts`), so a value closed over
 * directly here would be whatever the roster query returned on the first
 * render — `[]`, before the query has ever resolved. Reading through a ref
 * that a `useEffect` keeps current lets `items()` see the live roster on
 * every keystroke without rebuilding the editor.
 */
export function createMentionSuggestion(
  rosterRef: { current: readonly MentionRosterEntry[] },
  rolesRef: { current: readonly MentionRoleEntry[] } = { current: [] },
  /** Whether Frapp is offered, read on each keystroke like the roster. */
  askRef: { current: boolean } = { current: false },
): Omit<SuggestionOptions<MentionSuggestionItem>, "editor"> {
  return {
    char: "@",
    // Above the caret, as Slack's and Discord's are: the composer sits at the
    // bottom of the chat, and a short list opened below covered its toolbar
    // (#6485 captures). Floating UI still flips it where there's no room.
    placement: "top-start",
    // No `command` here — deliberately. `@tiptap/extension-mention`'s
    // default `command` (insert the node, add a trailing space, mind an
    // already-adjacent space) is exactly right and this object's `command`
    // key must stay *absent*, not `undefined`: the extension spreads this
    // object over its own defaults (`{ ...defaults, ...this }`), and an
    // absent key leaves the default in place while an explicit `undefined`
    // would overwrite it — silently turning "pick a mention" into a no-op.
    items: ({ query }) =>
      filterMentionEntries(
        rosterRef.current,
        rolesRef.current,
        query,
        askRef.current,
      ),
    render: suggestionPopupRender(
      MentionList,
      ({ items, command, loading }) => ({
        items,
        command,
        loading,
      }),
    ),
  };
}
