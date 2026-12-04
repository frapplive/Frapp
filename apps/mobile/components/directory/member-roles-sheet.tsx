import { forwardRef, useEffect, useMemo, useRef, useState } from "react";
import { eyebrowStyle } from "@/components/eyebrow";
import { Alert, Pressable, StyleSheet, Text, View } from "react-native";
import { BottomSheetModal, BottomSheetTextInput } from "@gorhom/bottom-sheet";
import { SignetTokens } from "@repo/theme/signet";
import { statusOf } from "@repo/api-sdk";
import { serverCopyOf } from "@repo/hooks/error-copy";
import {
  ASSIGN_COPY,
  memberAssignmentSections,
  useIsPermissionHidden,
  useRoles,
  useUpdateMemberRoles,
  type AssignmentRow,
} from "@repo/hooks";
import { typeRole, useFrappTheme } from "@/lib/theme";
import { useChapterBranding } from "@/lib/chapter-branding";
import { CheckGlyph } from "@/components/tasks/task-glyphs";
import {
  SheetBackToClose,
  SheetGrabber,
  SheetScrim,
  TallSheetHeader,
  sheetFieldStyles,
  useSheetBackgroundStyle,
  useSheetClose,
  useTallSheetProps,
  SHEET_STACK_BEHAVIOR,
} from "@/components/sheet-scaffold";
import {
  rolesSaveFailedBody,
  toggleRole,
  type RoleOption,
} from "@/lib/directory/role-editor";
import { BottomSheetFlatList } from "@/lib/sheet-scrollables";
import { useRolesData } from "@/lib/roles/use-roles-data";

/**
 * Give and take a member's roles (Paul, 2026-11-19: set from the person),
 * opened by "+ Add role" on their profile. The list is web's
 * (`memberAssignmentSections`): the roles under their tiers, then roles
 * outside them. A role the viewer can't give is shown, dimmed, with why.
 * Manual groups were listed here too until Paul removed them (#6290).
 *
 * A stacked tall sheet over the member's profile, as `new-task-sheet.tsx`
 * stacks its assignee picker.
 *
 * **Each tap saves**, as Discord's member role list does on a phone, so there
 * is no Save button to find at the foot of a 113-row list. Saves are sent one
 * at a time with the latest set, so quick taps can't land out of order, and a
 * failed save puts the list back to what the server last confirmed. The status
 * line under the search has a fixed height, so "Saving…" never moves a row.
 *
 * Taking away a member's last role with basic access (Member, or any role with
 * `members:view`) asks first, because it locks them out of chat the way the
 * 2026-11-07 testers were. President is shown but locked: it moves only with
 * Transfer presidency, and the API refuses it here.
 *
 * Rows keep their place as they are ticked: the order is by tier and the
 * role's own order, never by what the member holds.
 */
export interface MemberRolesSession {
  memberId: string;
  /** The member's `users.id`, which the rank rules place them by. */
  userId: string;
  /** Whether the viewer may tick roles (`roles:manage`). */
  canManageRoles: boolean;
  name: string;
  heldIds: string[];
  /** When the profile holding `heldIds` was fetched (ms since epoch). */
  fetchedAt: number;
}

interface SaveLine {
  name: string;
  /** What the server last confirmed. */
  confirmed: string[];
  /** The newest set this sheet chose, sent or waiting. */
  latest: string[];
  /** The newest set waiting behind the save in flight. */
  queued: string[] | null;
  inFlight: boolean;
  /** When the last save landed (ms since epoch), 0 for none. */
  savedAt: number;
}

export interface MemberRolesSheetProps {
  /** Set when the Roles row is tapped; the sheet reads it once per opening. */
  session: MemberRolesSession | null;
  options: readonly RoleOption[];
}

type SheetItem =
  | { type: "heading"; key: string; title: string }
  | { type: "role"; key: string; row: AssignmentRow; option: RoleOption };

type SaveStatus = "idle" | "saving" | "saved";

export const MemberRolesSheet = forwardRef<
  BottomSheetModal,
  MemberRolesSheetProps
>(function MemberRolesSheet({ session, options }, ref) {
  const { tokens } = useFrappTheme();
  const brand = useChapterBranding();
  const styles = createStyles(tokens, brand.accent);
  const backgroundStyle = useSheetBackgroundStyle();
  const tallSheet = useTallSheetProps();
  const closeSheet = useSheetClose(ref);
  const updateRoles = useUpdateMemberRoles();
  const rolesQuery = useRoles();
  const rolesData = useRolesData();
  const isHidden = useIsPermissionHidden();

  const [draft, setDraft] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<SaveStatus>("idle");

  // One save line per member, kept across openings, so a save still out when
  // the officer moves to someone else finishes (or fails out loud) on its own,
  // and coming back joins it rather than starting a second one. Refs, because
  // a save's continuation must see the latest values rather than the render it
  // started in.
  const linesRef = useRef(new Map<string, SaveLine>());
  // Set by the opening effect; a save updates the screen only while its
  // member is the one shown.
  const sessionRef = useRef<MemberRolesSession | null>(null);
  // The set the next tap starts from, so two taps inside one render don't
  // both start from the same stale `draft`.
  const draftRef = useRef<string[]>([]);

  useEffect(() => {
    sessionRef.current = session;
    if (!session) return;
    const line = linesRef.current.get(session.memberId);
    // The profile can predate this sheet's last save (the save, or its
    // refetch, may not have landed), so while a save is out, or the profile
    // was fetched before the last one landed, start from what this sheet
    // sent. Otherwise the profile is newer, and starting from it keeps a
    // change made elsewhere (on the web, by another officer) from being sent
    // back over.
    const keep =
      line !== undefined && (line.inFlight || line.savedAt > session.fetchedAt);
    const start = keep ? line.latest : session.heldIds;
    if (!keep) {
      linesRef.current.set(session.memberId, {
        name: session.name,
        confirmed: session.heldIds,
        latest: session.heldIds,
        queued: null,
        inFlight: false,
        savedAt: 0,
      });
    }
    draftRef.current = start;
    setDraft(start);
    setSearch("");
    setStatus(keep && line.inFlight ? "saving" : "idle");
  }, [session]);

  const items = useMemo<SheetItem[]>(() => {
    if (!session) return [];
    const sections = memberAssignmentSections({
      roles: rolesData.roles,
      tiers: rolesData.tiers,
      reach: rolesData.reach,
      canManageRoles: session.canManageRoles,
      heldRoleIds: draft,
      userId: session.userId,
      query: search,
      isHidden,
    });
    const optionsById = new Map(options.map((o) => [o.id, o]));
    const out: SheetItem[] = [];
    for (const section of sections) {
      const rows: SheetItem[] = [];
      for (const row of section.rows) {
        const option = optionsById.get(row.id);
        if (option)
          rows.push({ type: "role", key: `role:${row.id}`, row, option });
      }
      if (rows.length > 0) {
        out.push(
          {
            type: "heading",
            key: `heading:${section.key}`,
            title: section.title,
          },
          ...rows,
        );
      }
    }
    return out;
  }, [session, rolesData, draft, search, options, isHidden]);

  const isShown = (memberId: string) =>
    sessionRef.current?.memberId === memberId;

  async function send(memberId: string, line: SaveLine, ids: string[]) {
    line.inFlight = true;
    if (isShown(memberId)) setStatus("saving");
    let current = ids;
    try {
      // Taps that land while a save is out wait in `queued`; only the newest
      // set is sent next, since each save carries the whole list.
      for (;;) {
        await updateRoles.mutateAsync({ id: memberId, role_ids: current });
        line.confirmed = current;
        line.savedAt = Date.now();
        const next = line.queued;
        line.queued = null;
        if (!next) break;
        current = next;
      }
      if (isShown(memberId)) setStatus("saved");
    } catch (caught) {
      line.queued = null;
      line.latest = line.confirmed;
      if (isShown(memberId)) {
        draftRef.current = line.confirmed;
        setDraft(line.confirmed);
        setStatus("idle");
      }
      const status = statusOf(caught);
      // A 409 (#4830) also re-reads the member, in useUpdateMemberRoles.
      if (status === 400 || status === 409) void rolesQuery.refetch();
      // Said even when the officer has moved on, so no change is lost quietly.
      Alert.alert(
        ASSIGN_COPY.rolesFailed,
        rolesSaveFailedBody(
          status,
          isShown(memberId) ? null : line.name,
          serverCopyOf(caught),
        ),
      );
    } finally {
      line.inFlight = false;
    }
  }

  function apply(next: string[]) {
    const memberId = sessionRef.current?.memberId;
    const line = memberId ? linesRef.current.get(memberId) : undefined;
    if (!memberId || !line) return;
    draftRef.current = next;
    setDraft(next);
    line.latest = next;
    if (line.inFlight) {
      line.queued = next;
      return;
    }
    void send(memberId, line, next);
  }

  function onToggle(option: RoleOption) {
    if (!session || option.locked || !session.canManageRoles) return;
    const current = draftRef.current;
    const next = toggleRole(current, option.id, options);
    apply(next);
  }

  const statusText =
    status === "saving"
      ? "Saving…"
      : status === "saved"
        ? "Saved"
        : // A no-break space holds the line, so "Saving…" never shifts the list.
          "\u00a0";

  return (
    <BottomSheetModal
      ref={ref}
      stackBehavior={SHEET_STACK_BEHAVIOR}
      {...tallSheet}
      keyboardBehavior="interactive"
      backgroundStyle={backgroundStyle}
      handleComponent={SheetGrabber}
      backdropComponent={SheetScrim}
    >
      <SheetBackToClose onClose={closeSheet} />
      <BottomSheetFlatList
        onAccessibilityEscape={closeSheet}
        data={items}
        keyExtractor={(item: SheetItem) => item.key}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        // The title, search and status stay pinned over a long list.
        stickyHeaderIndices={[0]}
        ListHeaderComponent={
          <View style={styles.header}>
            <TallSheetHeader
              title={session ? `${session.name}'s roles` : "Roles"}
              onClose={closeSheet}
            />
            {/* `BottomSheetTextInput`, not `SearchField`: a plain input breaks
                the sheet's keyboard handling (`patterns.md`). */}
            <BottomSheetTextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Search roles"
              placeholderTextColor={tokens.color.text.muted}
              accessibilityLabel="Search roles"
              autoCapitalize="none"
              autoCorrect={false}
              style={styles.field}
            />
            <Text
              style={styles.status}
              accessibilityLiveRegion="polite"
              numberOfLines={1}
            >
              {statusText}
            </Text>
          </View>
        }
        ListEmptyComponent={
          <Text style={styles.empty}>
            {search.trim()
              ? "Nothing matches that search."
              : "This chapter has no roles yet."}
          </Text>
        }
        renderItem={({ item: entry }: { item: SheetItem }) => {
          if (entry.type === "heading") {
            return (
              <Text style={styles.heading} accessibilityRole="header">
                {entry.title}
              </Text>
            );
          }
          const { row } = entry;
          const disabled = row.disabledReason !== null;
          const checked = row.held;
          const dim = row.disabledReason !== null;
          return (
            <Pressable
              accessibilityRole={row.exclusive ? "radio" : "checkbox"}
              accessibilityLabel={row.name}
              accessibilityHint={row.disabledReason ?? undefined}
              accessibilityState={{ checked, disabled }}
              disabled={disabled}
              onPress={() => onToggle(entry.option)}
              style={({ pressed }) => [
                styles.row,
                pressed && !disabled ? styles.rowPressed : null,
              ]}
            >
              <View
                style={[
                  styles.dot,
                  row.color ? { backgroundColor: row.color } : null,
                ]}
              />
              <View style={styles.rowText}>
                <Text
                  style={[styles.rowLabel, dim ? styles.muted : null]}
                  numberOfLines={1}
                >
                  {row.name}
                </Text>
                {/* Why it can't be given, in full, else what it can do
                    (#6744) on one line, as web's list says under each name. */}
                <Text
                  style={styles.caption}
                  numberOfLines={row.disabledReason ? undefined : 1}
                >
                  {row.disabledReason ?? row.summary}
                </Text>
              </View>
              {/* A fixed slot, so names line up whichever rows are on. */}
              <View
                style={styles.check}
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                {row.exclusive ? (
                  // A base role is one pick of three (#5802): a radio, as
                  // web's card draws it.
                  <View
                    testID={`radio-${row.id}`}
                    style={[
                      styles.radio,
                      checked
                        ? {
                            borderColor: dim
                              ? tokens.color.text.muted
                              : brand.accent,
                          }
                        : null,
                    ]}
                  >
                    {checked ? (
                      <View
                        style={[
                          styles.radioDot,
                          {
                            backgroundColor: dim
                              ? tokens.color.text.muted
                              : brand.accent,
                          },
                        ]}
                      />
                    ) : null}
                  </View>
                ) : checked ? (
                  <CheckGlyph
                    color={dim ? tokens.color.text.muted : brand.accent}
                    size={16}
                  />
                ) : null}
              </View>
            </Pressable>
          );
        }}
      />
    </BottomSheetModal>
  );
});

function createStyles(tokens: SignetTokens, accent: string) {
  const fieldStyles = sheetFieldStyles(tokens, accent);
  const dotSize = 10;
  return StyleSheet.create({
    content: {
      paddingHorizontal: tokens.spacing.lg,
      paddingBottom: tokens.spacing.xl,
    },
    header: {
      gap: tokens.spacing.sm,
      paddingBottom: tokens.spacing.xs,
      // Sticky, so it paints the sheet's own fill over the rows passing under.
      backgroundColor: tokens.color.surface.popover,
    },
    field: fieldStyles.field,
    status: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    empty: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
      paddingVertical: tokens.spacing.md,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: tokens.spacing.sm,
      paddingVertical: tokens.spacing.sm,
      minHeight: tokens.touch.minimum,
    },
    heading: {
      ...eyebrowStyle(tokens),
      color: tokens.color.text.muted,
      paddingTop: tokens.spacing.md,
      paddingBottom: tokens.spacing.xs,
    },
    rowPressed: {
      opacity: 0.6,
    },
    dot: {
      width: dotSize,
      height: dotSize,
      borderRadius: dotSize / 2,
      backgroundColor: tokens.color.border.hairline,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      ...typeRole(tokens.typography.role.body),
      color: tokens.color.text.foreground,
    },
    muted: {
      color: tokens.color.text.muted,
    },
    caption: {
      ...typeRole(tokens.typography.role.caption),
      color: tokens.color.text.muted,
    },
    check: {
      width: 16,
      alignItems: "center",
    },
    radio: {
      width: 16,
      height: 16,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: tokens.color.border.input,
      alignItems: "center",
      justifyContent: "center",
    },
    radioDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
  });
}
