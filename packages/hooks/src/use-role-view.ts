import { useMemo, useState } from "react";
import { hsvToHex, type Hsv } from "@repo/color";
import {
  ROLE_COLOR_PICKER_COPY,
  ROLE_COLOR_SWATCHES,
  SELF_ASSIGNABLE_REFUSAL_COPY,
  SELF_ASSIGNABLE_SWITCH_DESCRIPTION,
  commitRoleColorHex,
  deleteRoleConfirm,
  isEveryoneRole,
  isRoleColorSwatch,
  outsideTiersHeading,
  pickRoleColor,
  roleColorLabel,
  roleColorPickNote,
  roleColorPickerStart,
  selfAssignableRefusal,
  type RoleColorPick,
} from "@repo/validation";
import { useOverrideOverlay } from "./permission-overlay";
import {
  isWildcardRole,
  previewPermissions,
  reachesOutside,
  reachesRole,
  reachesTier,
  type TieredRole,
  type TierRow,
} from "./role-tiers";
import {
  ROLES_PAGE_WORDS,
  overrideFromChoice,
  overrideRow,
  permissionGroups,
  switchLockedReason,
  useStepRole,
  type OverrideChoice,
  type RolesPageData,
} from "./roles-page";
import {
  rolesMenu,
  type PermissionSwitchesProps,
  type RolesFailed,
  type RolesMenuItem,
} from "./roles-view-model";
import { useDeleteRole, useUpdateRole } from "./use-roles";
import { lockedReasonFor } from "./use-roles-data";
import { useRolePermissionToggle } from "./use-who-can";

/*
 * A role, opened (R15Settings "A role, opened"; `view=role&item=<id>`), on
 * web (`RoleView`, `apps/web/frapp/settings/roles-role.tsx`) and the phone
 * (`RoleScreen`, `apps/mobile/frapp/settings/roles-role.tsx`): what can
 * change, the saves, the ⋯, the Tier and Color pickers' choices and the
 * permission rows. Each app draws them and says a failure its own way.
 */

/** What the app hands in: whether it is offline, its failure line, where a delete goes. */
type RoleViewEnv = {
  isOffline: boolean;
  failed: RolesFailed;
  /** The role is gone: back to the list. */
  onDeleted: () => void;
};

type RoleUpdateBody = Parameters<
  ReturnType<typeof useUpdateRole>["mutateAsync"]
>[0]["body"];

/** Everything above a role page's drawing. */
export function useRoleView(
  data: RolesPageData,
  role: TieredRole,
  { isOffline, failed, onDeleted }: RoleViewEnv,
) {
  const { roles, tiers, reach, canManage, memberCounts, holders } = data;
  const updateRole = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [membersOpen, setMembersOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const stepper = useStepRole(
    roles,
    tiers,
    (target) =>
      canManage &&
      (isWildcardRole(target)
        ? reach.wildcard
        : reachesRole(reach, target, tiers)),
  );

  const tier = tiers.find((candidate) => candidate.id === role.tier_id) ?? null;
  const everyone = isEveryoneRole(role);
  const wildcard = isWildcardRole(role);
  const editable = canManage && reachesRole(reach, role, tiers);
  const lockedReason = wildcard
    ? ROLES_PAGE_WORDS.wildcardLocked
    : lockedReasonFor({ canManage, reach }, editable, "role");
  const writable = editable && !isOffline;

  /** One field saved; a failure is said, then rethrown for the caller. */
  const save = (body: RoleUpdateBody) =>
    updateRole.mutateAsync({ id: role.id, body }).catch((error: unknown) => {
      failed(ROLES_PAGE_WORDS.saveFailed(role.name), error);
      throw error;
    });
  /** A save whose failure is said and goes no further (a picker, a switch). */
  const saveQuietly = (body: RoleUpdateBody) => void save(body).catch(() => {});

  const stepTo = (by: -1 | 1) =>
    void stepper
      .step(role, by)
      .catch((error: unknown) =>
        failed(ROLES_PAGE_WORDS.moveFailed(role.name), error),
      );

  const remove = () => {
    setConfirming(false);
    deleteRole
      .mutateAsync(role.id)
      .then(onDeleted, (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(role.name), error),
      );
  };

  const steps: RolesMenuItem[] = [];
  if (stepper.canStep(role, -1)) {
    steps.push({
      kind: "moveUp",
      label: ROLES_PAGE_WORDS.moveUp,
      disabled: isOffline,
      onSelect: () => stepTo(-1),
    });
  }
  if (stepper.canStep(role, 1)) {
    steps.push({
      kind: "moveDown",
      label: ROLES_PAGE_WORDS.moveDown,
      disabled: isOffline,
      onSelect: () => stepTo(1),
    });
  }
  const removal: RolesMenuItem[] = role.is_system
    ? []
    : [
        {
          kind: "delete",
          label: ROLES_PAGE_WORDS.deleteRole,
          danger: true,
          disabled: isOffline || deleteRole.isPending,
          onSelect: () => setConfirming(true),
        },
      ];

  const pickRefusal = role.system_key
    ? null
    : selfAssignableRefusal({
        system_key: role.system_key,
        tier_id: tier?.id ?? null,
        permissions: role.permissions,
      });

  return {
    tier,
    everyone,
    wildcard,
    editable,
    lockedReason,
    writable,
    /** A save is in flight: the switches and Color hold. */
    saving: updateRole.isPending,
    saveQuietly,
    /** The rename itself; each app wraps it in its `savedOrSaid`. */
    rename: (name: string) =>
      updateRole.mutateAsync({ id: role.id, body: { name } }),
    menu: editable && !everyone ? rolesMenu(steps, removal) : [],
    /**
     * View as this role (#4072): what a member holding only it (and the
     * Everyone role) can do, or `null` where it isn't offered. Anyone who
     * can edit roles may look, at any role but the President's, which can
     * do everything; looking changes nothing, so the rank rules that guard
     * edits don't apply.
     */
    viewAs: canManage && !wildcard ? previewPermissions(role, roles) : null,
    confirming,
    setConfirming,
    confirmWords: deleteRoleConfirm(role.name),
    remove,
    membersOpen,
    setMembersOpen,
    count: memberCounts ? (memberCounts.get(role.id) ?? 0) : null,
    names: holders.get(role.id) ?? [],
    mentionWords: everyone
      ? ROLES_PAGE_WORDS.everyoneMention
      : ROLES_PAGE_WORDS.mention,
    /** Non-chapter business: why a role can't be one yet, else what it means. */
    pickableMeta:
      pickRefusal && !role.self_assignable
        ? SELF_ASSIGNABLE_REFUSAL_COPY[pickRefusal]
        : SELF_ASSIGNABLE_SWITCH_DESCRIPTION,
    pickableDisabled:
      !writable ||
      updateRole.isPending ||
      (!!pickRefusal && !role.self_assignable),
  };
}

/** The Tier picker's value for "outside the tiers". */
export const ROLE_TIER_OUTSIDE = "outside";

/**
 * The role's tier, as a picker: every tier the viewer reaches (and the one
 * it is in), then outside the tiers. A Non-chapter business role stays
 * outside, as the API holds it (#4958).
 */
export function roleTierChoices(
  data: Pick<RolesPageData, "tiers" | "reach" | "words">,
  role: TieredRole,
): {
  value: string;
  options: { value: string; label: string }[];
  /** A picked value as the API takes it: a tier's id, or null for outside. */
  tierIdOf: (value: string) => string | null;
} {
  const { tiers, reach, words } = data;
  const current =
    tiers.find((candidate) => candidate.id === role.tier_id)?.id ?? null;
  return {
    value: current ?? ROLE_TIER_OUTSIDE,
    options: [
      ...tiers
        .filter(
          (candidate) =>
            candidate.id === current ||
            (!role.self_assignable && reachesTier(reach, candidate)),
        )
        .map((candidate) => ({ value: candidate.id, label: candidate.name })),
      ...(current === null || reachesOutside(reach)
        ? [
            {
              value: ROLE_TIER_OUTSIDE,
              label: outsideTiersHeading(words.plural),
            },
          ]
        : []),
    ],
    tierIdOf: (value) => (value === ROLE_TIER_OUTSIDE ? null : value),
  };
}

/**
 * Color (#5966): No color, Custom, the thirty readable swatches by hue,
 * then the chapter's own colours (`chapterColors`, from
 * `useChapterRoleColors`) that aren't among them. A swatch closes the
 * chooser and saves only a change.
 *
 * Custom is a saturation and brightness square, a hue bar and a hex field.
 * A colour set there goes through `pickRoleColor`, so one that wouldn't
 * read is made lighter and red or gold moves to the nearest allowed hue,
 * with one line saying so (`roleColorPickNote`). It shows as it's set and
 * applies once, when the chooser closes, however many drags it took, as
 * iOS's colour picker does, so a drag is one save, not one per step. A
 * saved custom colour shows Custom pressed, open on its own colour.
 */
export function useRoleColorPicker(
  value: string | null,
  onPick: (color: string | null) => void,
  chapterColors: readonly string[],
) {
  const [open, setOpenState] = useState(false);
  const [draft, setDraft] = useState<RoleColorPick | null>(null);
  const [customOpen, setCustomOpen] = useState(false);
  const [hsv, setHsv] = useState<Hsv>(() => roleColorPickerStart(value));
  const [hexText, setHexText] = useState(value ?? "");
  const [hexInvalid, setHexInvalid] = useState(false);
  const swatches = useMemo(
    () => [
      ...ROLE_COLOR_SWATCHES.map((swatch) => ({
        hex: swatch.hex as string,
        label: swatch.label as string,
      })),
      ...chapterColors
        .filter(
          (hex) =>
            !ROLE_COLOR_SWATCHES.some(
              (swatch) => swatch.hex.toUpperCase() === hex.toUpperCase(),
            ),
        )
        .map((hex) => ({ hex, label: roleColorLabel(hex) })),
    ],
    [chapterColors],
  );
  /** What the chooser shows: Custom's colour while it's set, else the saved one. */
  const shown = draft?.hex ?? value;
  const custom = (color: string | null) =>
    color !== null && !isRoleColorSwatch(color);

  /**
   * Opening starts on the saved colour; closing applies Custom's, once. A
   * hex still in the field when the chooser closes (Escape, a click or a
   * swipe away, before the field was left) counts as committed, so a pasted
   * colour isn't lost; one that isn't a colour is dropped.
   */
  const setOpen = (next: boolean) => {
    if (next) {
      setCustomOpen(custom(value));
      setHsv(roleColorPickerStart(value));
      setHexText(value ?? "");
      setHexInvalid(false);
    } else {
      const typed = customOpen ? commitRoleColorHex(hexText, shown) : null;
      const final = typed && typed !== "invalid" ? typed : draft;
      if (final && final.hex !== value) onPick(final.hex);
    }
    setDraft(null);
    setOpenState(next);
  };

  /** Custom's colour as the square or the bar set it. */
  const move = (next: Hsv) => {
    setHsv(next);
    setHexInvalid(false);
    const made = pickRoleColor(hsvToHex(next));
    if (!made) return;
    setDraft(made);
    setHexText(made.hex);
  };

  /**
   * The hex field's text on Enter, Done or leaving it: the field and the
   * thumbs go to the colour that will be saved, which the note explains.
   */
  const commitHex = () => {
    const made = commitRoleColorHex(hexText, shown);
    if (made === null) return;
    if (made === "invalid") {
      setHexInvalid(true);
      return;
    }
    setHexInvalid(false);
    setHexText(made.hex);
    setHsv(roleColorPickerStart(made.hex));
    setDraft(made);
  };

  return {
    open,
    setOpen,
    swatches,
    shown,
    pick: (next: string | null) => {
      setDraft(null);
      setOpenState(false);
      if (next !== value) onPick(next);
    },
    same: (hex: string) => shown?.toUpperCase() === hex.toUpperCase(),
    /** Custom is pressed while the colour shown is none of the thirty. */
    customPressed: custom(shown),
    custom: {
      open: customOpen,
      toggle: () => setCustomOpen(!customOpen),
      hsv,
      move,
      hexText,
      setHexText: (text: string) => {
        setHexText(text);
        setHexInvalid(false);
      },
      commitHex,
      hexInvalid,
      /** The one line under the field: a typing mistake, or what changed. */
      note: hexInvalid
        ? ROLE_COLOR_PICKER_COPY.hexInvalid
        : roleColorPickNote(draft),
    },
  };
}

const CHOICE_LABEL: Record<Exclude<OverrideChoice, "tier">, string> = {
  on: ROLES_PAGE_WORDS.on,
  off: ROLES_PAGE_WORDS.off,
};

/**
 * A role in a tier: each permission set apart from its tier where it needs
 * to be, one key of `permission_overrides` per pick, so two quick picks on
 * different rows never overwrite each other.
 */
export function useRoleOverrides(
  role: TieredRole,
  tier: TierRow,
  {
    reachHolds,
    isHidden,
    lockedReason,
    failed,
  }: {
    reachHolds: (permission: string) => boolean;
    isHidden: (permission: string) => boolean;
    lockedReason: string | null;
    failed: RolesFailed;
  },
) {
  const updateRole = useUpdateRole();
  const overlay = useOverrideOverlay(
    role,
    (permission, value) =>
      updateRole.mutateAsync({
        id: role.id,
        body: { permission_overrides: { [permission]: value } },
      }),
    (error) => failed(ROLES_PAGE_WORDS.saveFailed(role.name), error),
  );
  const groups = permissionGroups(
    [
      ...tier.permissions,
      ...role.permissions,
      ...Object.keys(role.permission_overrides),
    ],
    isHidden,
  );
  /** One permission's row: what it ends up with and the answers offered. */
  const rowOf = (permission: string) => {
    const row = overrideRow({
      tierPermissions: tier.permissions,
      storedOverride: role.permission_overrides[permission],
      override: overlay.overrideOf(permission),
      permission,
      canGive: reachHolds(permission),
    });
    return {
      ...row,
      shown: row.holds ? ROLES_PAGE_WORDS.on : ROLES_PAGE_WORDS.off,
      // On is offered only to who holds it (#4071): said on the row, as the
      // tier page says a switch it can't turn on.
      onRefused: !lockedReason && !row.choices.includes("on"),
      options: row.choices.map((choice) =>
        choice === "tier"
          ? {
              value: choice,
              label: ROLES_PAGE_WORDS.sameAsTier,
              detail: row.tierHas ? ROLES_PAGE_WORDS.on : ROLES_PAGE_WORDS.off,
            }
          : { value: choice, label: CHOICE_LABEL[choice] },
      ),
    };
  };
  return {
    groups,
    rowOf,
    /** The permission whose pick is saving, held until it lands. */
    pending: overlay.pending,
    pick: (permission: string, choice: OverrideChoice) =>
      void overlay.set(permission, overrideFromChoice(choice)),
  };
}

/**
 * A role with no tier to follow (outside the tiers, or the President's,
 * which holds everything): one switch per permission, saved as its whole
 * list. Answers `PermissionSwitches`' props.
 */
export function useRoleOwnSwitches(
  data: Pick<RolesPageData, "reach">,
  role: TieredRole,
  {
    wildcard,
    lockedReason,
    disabled,
    failed,
  }: {
    wildcard: boolean;
    lockedReason: string | null;
    disabled: boolean;
    failed: RolesFailed;
  },
): PermissionSwitchesProps {
  const holders = useMemo(() => [role], [role]);
  const overlay = useRolePermissionToggle(holders, (holder, error) =>
    failed(ROLES_PAGE_WORDS.saveFailed(holder.name), error),
  );
  const held = overlay.permissionsOf(role);
  return {
    holderName: role.name,
    extra: wildcard ? [] : held,
    isOn: (permission) => wildcard || held.includes(permission),
    onToggle: (permission, on) => void overlay.toggle(role, permission, on),
    lockedReason,
    rowLockedReason: (permission, on) =>
      switchLockedReason(data.reach, permission, on, role),
    pendingPermission:
      overlay.pending?.id === role.id ? overlay.pending.permission : null,
    disabled,
  };
}
