import { useEffect, useMemo, useRef, useState } from "react";
import { hsvToHex, type Hsv } from "@repo/color";
import {
  LOCKED_WORDS,
  ROLE_AREAS,
  ROLE_AREA_FIELDS,
  ROLE_COLOR_PICKER_COPY,
  ROLE_COLOR_SWATCHES,
  ROLE_INCLUSION_COPY,
  SELF_ASSIGNABLE_KEYED_CODE,
  SELF_ASSIGNABLE_LEAVES_OUT_CODE,
  SELF_ASSIGNABLE_PERMISSIONS_CODE,
  SELF_ASSIGNABLE_TIERED_CODE,
  commitRoleColorHex,
  deleteRoleConfirm,
  isActiveRole,
  isEveryoneRole,
  isRoleColorSwatch,
  outsideTiersHeading,
  permissionsNotGivable,
  pickRoleColor,
  roleColorLabel,
  roleColorPickNote,
  roleColorPickerStart,
  roleHasInclusionSwitches,
  roleIncludes,
  selfAssignableRefusal,
  type RoleArea,
  type RoleColorPick,
  type SelfAssignableRefusal,
} from "@repo/validation";
import { useFirstHold } from "./first-try";
import { useOverrideOverlay, usePicks } from "./permission-overlay";
import { useRoleMenuSteps } from "./role-menu-steps";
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
  type OverrideChoice,
  type RolesPageData,
} from "./roles-page";
import {
  rolesMenu,
  rolesViewState,
  type PermissionSwitchesProps,
  type RolesFailed,
} from "./roles-view-model";
import { savedOrSaid } from "./saved-or-said";
import { useRoleEmail } from "./use-role-emails";
import { useDeleteRole, useUpdateRole } from "./use-roles";
import { lockedWordFor } from "./use-roles-data";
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

/** A field of a role that is one switch on its page. */
type RoleSwitchField =
  "mentionable" | "self_assignable" | (typeof ROLE_AREA_FIELDS)[RoleArea];

/**
 * The page's own switches (#8816): each shows its new position from the
 * press and saves its own field, so flipping several in a row keeps every
 * one. They save one after another, which leaves a switch flipped twice as
 * it was last pressed; `save` resolves once the roles are read again, so
 * dropping the flip then shows the saved role, and a refused one goes back.
 */
function useRoleFlips(
  role: TieredRole,
  save: (body: RoleUpdateBody) => Promise<unknown>,
) {
  const { picks, show } = usePicks<boolean, RoleSwitchField>();
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const flip = (field: RoleSwitchField, on: boolean) => {
    const settled = show(field, on);
    saving.current = saving.current
      .then(() => save({ [field]: on }))
      .then(settled, settled);
  };
  const shown: TieredRole = { ...role };
  for (const [field, pick] of Object.entries(picks)) {
    shown[field as RoleSwitchField] = pick.value;
  }
  return { shown, flip };
}

/** Each Included in row's glyph: its place's own, by name for both apps. */
const ROLE_AREA_SYMBOLS = {
  events: "calendar",
  tasks: "task",
  study_hours: "study",
  points: "points",
} as const satisfies Record<RoleArea, string>;

/** The role an address names and its email, drawn together once both came. */
export function useOpenedRole(data: RolesPageData, roleId: string | undefined) {
  const role = data.roles.find((each) => each.id === roleId) ?? null;
  const email = useRoleEmail(role, data.canManage);
  const state = rolesViewState(data, "roles", role !== null);
  const held = useFirstHold(state === "loading" || email.coming, roleId);
  return { role, email, state: held ? ("loading" as const) : state };
}

/** Everything above a role page's drawing. */
export function useRoleView(
  data: RolesPageData,
  role: TieredRole,
  { isOffline, failed, onDeleted }: RoleViewEnv,
) {
  const { roles, tiers, reach, canManage, words } = data;
  const updateRole = useUpdateRole();
  // The switches' own, so one saving doesn't hold Color.
  const updateSwitch = useUpdateRole();
  const deleteRole = useDeleteRole();
  const [confirming, setConfirming] = useState(false);
  const { stepsFor, deleteFor } = useRoleMenuSteps(data, {
    isOffline,
    failed,
  });

  const tier = tiers.find((candidate) => candidate.id === role.tier_id) ?? null;
  const everyone = isEveryoneRole(role);
  const wildcard = isWildcardRole(role);
  const editable = canManage && reachesRole(reach, role, tiers);
  const lockedReason = wildcard
    ? ROLES_PAGE_WORDS.wildcardLocked
    : lockedWordFor({ canManage, reach }, editable);
  const writable = editable && !isOffline;
  // Its email (#6598). Nothing else about the President's role changes here,
  // but whoever holds it sets its email. Setting one hands out what the role
  // carries, so it takes holding that; removing one doesn't.
  const emailRemovable = wildcard ? canManage && reach.wildcard : editable;
  const emailSettable =
    emailRemovable &&
    permissionsNotGivable(reach, role.permissions, roles).length === 0;

  const sayFailed = (error: unknown) =>
    failed(ROLES_PAGE_WORDS.saveFailed(role.name), error);
  /** A picker's save, whose failure is said and goes no further. */
  const saveQuietly = (body: RoleUpdateBody) =>
    void updateRole.mutateAsync({ id: role.id, body }).catch(sayFailed);
  const { shown, flip } = useRoleFlips(role, (body) =>
    updateSwitch.mutateAsync({ id: role.id, body }).catch(sayFailed),
  );

  const remove = () => {
    setConfirming(false);
    deleteRole
      .mutateAsync(role.id)
      .then(onDeleted, (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(role.name), error),
      );
  };

  const steps = stepsFor(role);
  const removal = deleteFor(role, {
    pending: deleteRole.isPending,
    ask: () => setConfirming(true),
  });

  const tierChoices = roleTierChoices(data, { ...role, ...shown });
  const pickRefusal = role.system_key
    ? null
    : selfAssignableRefusal({ ...shown, tier_id: tier?.id ?? null });

  /** What a role can't be yet is a fact, its lock saying what is in the way. */
  const notPickable: Record<SelfAssignableRefusal, string> = {
    [SELF_ASSIGNABLE_KEYED_CODE]: ROLES_PAGE_WORDS.builtIn,
    [SELF_ASSIGNABLE_TIERED_CODE]: ROLES_PAGE_WORDS.notPickable.tier(
      words.plural,
    ),
    [SELF_ASSIGNABLE_PERMISSIONS_CODE]:
      ROLES_PAGE_WORDS.notPickable.permissions,
    [SELF_ASSIGNABLE_LEAVES_OUT_CODE]: ROLES_PAGE_WORDS.notPickable.leavesOut,
  };

  /**
   * Included in (#8816): one switch per area, each saving its own field, or
   * none where the role has no switches (Everyone, and a role members pick
   * themselves).
   */
  const inclusions = roleHasInclusionSwitches(shown)
    ? ROLE_AREAS.map((area) => ({
        area,
        symbol: ROLE_AREA_SYMBOLS[area],
        title: ROLE_INCLUSION_COPY.rows[area],
        /** The switch's own name: "Points" alone wouldn't say what it does. */
        label: `${ROLE_INCLUSION_COPY.heading} ${ROLE_INCLUSION_COPY.rows[area]}`,
        on: roleIncludes(shown, area),
        set: (on: boolean) => flip(ROLE_AREA_FIELDS[area], on),
      }))
    : [];

  return {
    tier,
    everyone,
    wildcard,
    editable,
    email: {
      removable: emailRemovable,
      settable: emailSettable,
      lockedReason: emailSettable ? null : (lockedReason ?? LOCKED_WORDS.why),
    },
    lockedReason,
    /**
     * Everyone keeps its name, and it and Actives keep their tier. A role
     * with only one place to be says why.
     */
    nameLocked: lockedReason ?? (everyone ? ROLES_PAGE_WORDS.builtIn : null),
    tierLocked:
      lockedReason ??
      (everyone || isActiveRole(role) ? ROLES_PAGE_WORDS.builtIn : null) ??
      (tierChoices.options.length > 1
        ? null
        : shown.self_assignable
          ? ROLES_PAGE_WORDS.nonChapterBusiness
          : data.tiers.length === 0
            ? ROLES_PAGE_WORDS.noTiers(words.plural)
            : LOCKED_WORDS.why),
    tierChoices,
    writable,
    /** Offline, or a pick being saved: Color holds. */
    colorHeld: isOffline || updateRole.isPending,
    saveQuietly,
    mentionable: shown.mentionable,
    setMentionable: (on: boolean) => flip("mentionable", on),
    /** A failed rename says "Couldn't rename X" in a toast (#7595). */
    rename: (name: string) =>
      savedOrSaid(
        () => updateRole.mutateAsync({ id: role.id, body: { name } }),
        ROLES_PAGE_WORDS.renameFailed(role.name),
      ),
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
    mentionWords: everyone
      ? ROLES_PAGE_WORDS.everyoneMention
      : ROLES_PAGE_WORDS.mention,
    pickable: shown.self_assignable,
    setPickable: (on: boolean) => flip("self_assignable", on),
    pickableLocked:
      lockedReason ??
      (pickRefusal && !shown.self_assignable ? notPickable[pickRefusal] : null),
    inclusions,
  };
}

/** A role's page, as both apps draw it. */
export type RoleView = ReturnType<typeof useRoleView>;

/** The Tier picker's choices. */
export type RoleTierChoices = ReturnType<typeof roleTierChoices>;

/** The Tier picker's value for "outside the tiers". */
const ROLE_TIER_OUTSIDE = "outside";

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
  // The page going away (Back) closes the chooser, which nothing else says.
  const gone = useRef(() => {});
  useEffect(() => {
    gone.current = () => {
      if (open) setOpen(false);
    };
  });
  useEffect(() => () => gone.current(), []);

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
  /** `null` for a role outside the tiers, whose page draws its own switches. */
  tier: TierRow | null,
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
  const tierPermissions = tier?.permissions ?? [];
  const groups = permissionGroups(
    [
      ...tierPermissions,
      ...role.permissions,
      ...Object.keys(role.permission_overrides),
    ],
    isHidden,
  );
  /** One permission's row: what it ends up with and the answers offered. */
  const rowOf = (permission: string) => {
    const row = overrideRow({
      tierPermissions,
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
 * list. Answers `PermissionSwitchesProps`.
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
  const overlay = useRolePermissionToggle((holder, error) =>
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
