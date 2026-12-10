"use client";

import {
  ArrowDown,
  ArrowUp,
  Ban,
  ChevronDown,
  ChevronRight,
  Trash2,
} from "lucide-react";
import { useMemo, useState } from "react";
import {
  useChapterRoleColors,
  useDeleteRole,
  useUpdateRole,
} from "@repo/hooks";
import {
  useOverrideOverlay,
  usePermissionOverlay,
} from "@repo/hooks/permission-overlay";
import {
  ROLES_PAGE_WORDS,
  overrideFromChoice,
  overrideRow,
  permissionGroups,
  roleHoldersValue,
  switchLockedReason,
  useStepRole,
  type OverrideChoice,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  isWildcardRole,
  mayGrant,
  reachesOutside,
  reachesRole,
  reachesTier,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import { lockedReasonFor } from "@repo/hooks/use-roles-data";
import { useIsPermissionHidden } from "@repo/hooks";
import {
  CONTROL_WORDS,
  ROLE_COLOR_SWATCHES,
  ROLE_NAME_MAX_LENGTH,
  SELF_ASSIGNABLE_REFUSAL_COPY,
  SELF_ASSIGNABLE_SWITCH_DESCRIPTION,
  deleteRoleConfirm,
  isActiveRole,
  isEveryoneRole,
  outsideTiersHeading,
  roleColorLabel,
  roleColorOrNull,
  selfAssignableRefusal,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { Dialog } from "../ui/dialog";
import { FOCUS_CLASS } from "../ui/focus";
import type { MenuEntry } from "../ui/menu";
import { Picker, PickerPill, type PickerOption } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { RowValue } from "./notifications-page";
import {
  ColorDot,
  GoneLine,
  LockedLine,
  PermissionSwitches,
  RolesLoadFailed,
  ViewHead,
  ViewSkeleton,
  failed,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

/** The Tier picker's value for "outside the tiers". */
const OUTSIDE = "outside";

/**
 * A role, opened (R15Settings "A role, opened"; `?view=role&item=<id>`):
 * its name, then Tier, Color, Members and Can be @mentioned, each saved the
 * moment it changes (rulebook § 9), then its permissions. A role in a tier
 * lists each permission with what it ends up with, On or Off, and a menu of
 * three answers: the same as the tier, On, Off (Discord's per-role override:
 * inherit, allow, deny). One set apart from its tier takes the chapter's
 * colour on its value and says "Set for this role" under its name, since
 * colour alone is weak. A role outside the tiers has no tier to follow, so
 * it shows one switch per permission. Move up, Move down and Delete sit in
 * the ⋯.
 *
 * Reads take `members:view`; every write `roles:manage` and the rank rules
 * (`PATCH /v1/roles/:id`, `DELETE /v1/roles/:id`, `PUT /v1/roles/order`).
 *
 * The phone's screen is `RoleScreen` in
 * `apps/mobile/frapp/settings/roles-role.tsx`.
 */
export function RoleView({
  data,
  roleId,
  onBack,
}: {
  data: RolesPageData;
  roleId: string | undefined;
  onBack: () => void;
}) {
  const { rolesQuery, tiersQuery, roles } = data;
  const role = roles.find((candidate) => candidate.id === roleId) ?? null;
  const head = <ViewHead backTo={ROLES_PAGE_WORDS.title} onBack={onBack} />;
  if (rolesQuery.isPending || tiersQuery.isPending) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head}
        <ViewSkeleton />
      </div>
    );
  }
  if (!rolesQuery.data && (rolesQuery.isError || tiersQuery.isError)) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head}
        <RolesLoadFailed data={data} />
      </div>
    );
  }
  if (!role) {
    return (
      <div className="fr:flex fr:flex-col fr:gap-4">
        {head}
        <GoneLine what="role" backTo={ROLES_PAGE_WORDS.title} onBack={onBack} />
      </div>
    );
  }
  return <RoleBody key={role.id} data={data} role={role} onBack={onBack} />;
}

function RoleBody({
  data,
  role,
  onBack,
}: {
  data: RolesPageData;
  role: TieredRole;
  onBack: () => void;
}) {
  const { roles, tiers, reach, canManage, words, memberCounts, holders, hues } =
    data;
  const { isOffline } = useNetwork();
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

  const save = (body: Parameters<typeof updateRole.mutateAsync>[0]["body"]) =>
    updateRole.mutateAsync({ id: role.id, body }).catch((error: unknown) => {
      failed(ROLES_PAGE_WORDS.saveFailed(role.name), error);
      throw error;
    });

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
      .then(onBack, (error: unknown) =>
        failed(ROLES_PAGE_WORDS.deleteFailed(role.name), error),
      );
  };

  const menu: MenuEntry[] =
    editable && !everyone
      ? [
          ...(stepper.canStep(role, -1)
            ? [
                {
                  label: ROLES_PAGE_WORDS.moveUp,
                  icon: <ArrowUp />,
                  disabled: isOffline,
                  onSelect: () => stepTo(-1),
                },
              ]
            : []),
          ...(stepper.canStep(role, 1)
            ? [
                {
                  label: ROLES_PAGE_WORDS.moveDown,
                  icon: <ArrowDown />,
                  disabled: isOffline,
                  onSelect: () => stepTo(1),
                },
              ]
            : []),
          ...(role.is_system
            ? []
            : [
                "separator" as const,
                {
                  label: ROLES_PAGE_WORDS.deleteRole,
                  icon: <Trash2 />,
                  danger: true,
                  disabled: isOffline || deleteRole.isPending,
                  onSelect: () => setConfirming(true),
                },
              ]),
        ]
      : [];

  const count = memberCounts ? (memberCounts.get(role.id) ?? 0) : null;
  const names = holders.get(role.id) ?? [];
  const confirmWords = deleteRoleConfirm(role.name);
  const pickRefusal = role.system_key
    ? null
    : selfAssignableRefusal({
        system_key: role.system_key,
        tier_id: tier?.id ?? null,
        permissions: role.permissions,
      });

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <ViewHead
        backTo={ROLES_PAGE_WORDS.title}
        onBack={onBack}
        title={role.name}
        lead={<ColorDot hex={hues.get(role.id)} />}
        menu={menu.filter(
          (entry, index, all) =>
            entry !== "separator" || (index > 0 && index < all.length - 1),
        )}
      />
      {everyone ? (
        <LockedLine>{ROLES_PAGE_WORDS.everyoneLine}</LockedLine>
      ) : null}
      {lockedReason ? <LockedLine>{lockedReason}</LockedLine> : null}
      <SavedField
        label={ROLES_PAGE_WORDS.name}
        value={role.name}
        maxLength={ROLE_NAME_MAX_LENGTH}
        required
        disabled={!writable || everyone}
        onSave={(name) =>
          savedOrSaid(
            () => updateRole.mutateAsync({ id: role.id, body: { name } }),
            ROLES_PAGE_WORDS.renameFailed(role.name),
          )
        }
      />
      <Group>
        <Row
          size="compact"
          title={words.Singular}
          trailing={
            <TierPicker
              data={data}
              role={role}
              disabled={!writable || everyone || isActiveRole(role)}
              onPick={(tierId) =>
                void save({ tier_id: tierId }).catch(() => {})
              }
            />
          }
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.color}
          trailing={
            <ColorPicker
              value={roleColorOrNull(role.color)}
              disabled={!writable || updateRole.isPending}
              onPick={(color) => void save({ color }).catch(() => {})}
            />
          }
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.members}
          onOpen={
            names.length > 0 ? () => setMembersOpen(!membersOpen) : undefined
          }
          trailing={
            <>
              <RowValue>{roleHoldersValue(count, names)}</RowValue>
              {names.length > 0 ? (
                membersOpen ? (
                  <ChevronDown
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                ) : (
                  <ChevronRight
                    aria-hidden="true"
                    className="fr:size-icon-small fr:text-text-faint"
                  />
                )
              ) : null}
            </>
          }
        />
        {membersOpen
          ? names.map((name, index) => (
              <Row key={`${name}-${index}`} size="compact" title={name} />
            ))
          : null}
        <Row
          size="compact"
          title={
            everyone
              ? ROLES_PAGE_WORDS.everyoneMention
              : ROLES_PAGE_WORDS.mention
          }
          trailing={
            <Switch
              label={
                everyone
                  ? ROLES_PAGE_WORDS.everyoneMention
                  : ROLES_PAGE_WORDS.mention
              }
              checked={role.mentionable}
              disabled={!writable || updateRole.isPending}
              onCheckedChange={(on) =>
                void save({ mentionable: on }).catch(() => {})
              }
            />
          }
        />
        {role.system_key ? null : (
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            meta={
              pickRefusal && !role.self_assignable
                ? SELF_ASSIGNABLE_REFUSAL_COPY[pickRefusal]
                : SELF_ASSIGNABLE_SWITCH_DESCRIPTION
            }
            trailing={
              <Switch
                label={ROLES_PAGE_WORDS.nonChapterBusiness}
                checked={role.self_assignable}
                disabled={
                  !writable ||
                  updateRole.isPending ||
                  (!!pickRefusal && !role.self_assignable)
                }
                onCheckedChange={(on) =>
                  void save({ self_assignable: on }).catch(() => {})
                }
              />
            }
          />
        )}
      </Group>
      {tier && !wildcard ? (
        <OverrideList
          role={role}
          tier={tier}
          reachHolds={(permission) => mayGrant(reach, permission)}
          lockedReason={lockedReason}
          disabled={isOffline}
        />
      ) : (
        <OwnSwitches
          data={data}
          role={role}
          wildcard={wildcard}
          lockedReason={lockedReason}
          disabled={isOffline}
        />
      )}
      <Dialog
        open={confirming}
        onOpenChange={setConfirming}
        title={confirmWords.title}
        line={confirmWords.body}
        actions={
          <>
            <Button variant="quiet" onClick={() => setConfirming(false)}>
              {CONTROL_WORDS.cancel}
            </Button>
            <Button variant="danger" onClick={remove}>
              {confirmWords.action}
            </Button>
          </>
        }
      />
    </div>
  );
}

/**
 * The role's tier, as a picker: every tier the viewer reaches (and the one
 * it is in), then outside the tiers. A Non-chapter business role stays
 * outside, as the API holds it (#4958).
 */
function TierPicker({
  data,
  role,
  disabled,
  onPick,
}: {
  data: RolesPageData;
  role: TieredRole;
  disabled: boolean;
  onPick: (tierId: string | null) => void;
}) {
  const { tiers, reach, words } = data;
  const current =
    tiers.find((candidate) => candidate.id === role.tier_id)?.id ?? null;
  const options: PickerOption<string>[] = [
    ...tiers
      .filter(
        (candidate) =>
          candidate.id === current ||
          (!role.self_assignable && reachesTier(reach, candidate)),
      )
      .map((candidate) => ({ value: candidate.id, label: candidate.name })),
    ...(current === null || reachesOutside(reach)
      ? [{ value: OUTSIDE, label: outsideTiersHeading(words.plural) }]
      : []),
  ];
  return (
    <Picker<string>
      size="chip"
      align="end"
      label={words.Singular}
      value={current ?? OUTSIDE}
      options={options}
      disabled={disabled || options.length < 2}
      onChange={(next) => onPick(next === OUTSIDE ? null : next)}
    />
  );
}

/**
 * Color: the value and its dot, opening the thirty readable swatches by
 * hue, then the chapter's own colours, with No color first (the role colour
 * control's set, `ROLE_COLOR_SWATCHES`). A pick saves at once.
 */
function ColorPicker({
  value,
  disabled,
  onPick,
}: {
  value: string | null;
  disabled: boolean;
  onPick: (color: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const chapterColors = useChapterRoleColors();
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
  const pick = (next: string | null) => {
    setOpen(false);
    if (next !== value) onPick(next);
  };
  const same = (hex: string) => value?.toUpperCase() === hex.toUpperCase();
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="end"
      width="content"
      label={ROLES_PAGE_WORDS.color}
      trigger={
        <PickerPill
          size="chip"
          label={ROLES_PAGE_WORDS.color}
          shown={roleColorLabel(value)}
          lead={<ColorDot hex={value} />}
          disabled={disabled}
        />
      }
    >
      <div className="fr:flex fr:flex-col fr:gap-2">
        <button
          type="button"
          aria-pressed={value === null}
          onClick={() => pick(null)}
          className={cn(
            "fr:flex fr:h-control-small fr:cursor-pointer fr:items-center fr:gap-2 fr:rounded-tile fr:border-0 fr:bg-transparent fr:px-2 fr:text-label fr:text-text fr:hover:bg-fill-hover",
            value === null && "fr:bg-held",
            FOCUS_CLASS,
          )}
        >
          <Ban
            aria-hidden="true"
            className="fr:size-icon-small fr:text-text-muted"
          />
          {roleColorLabel(null)}
        </button>
        <div
          role="group"
          aria-label={ROLES_PAGE_WORDS.color}
          className="fr:grid fr:grid-cols-10 fr:gap-1.5"
        >
          {swatches.map((swatch) => (
            <button
              key={swatch.hex}
              type="button"
              aria-label={swatch.label}
              aria-pressed={same(swatch.hex)}
              onClick={() => pick(swatch.hex)}
              className={cn(
                "fr:size-icon fr:cursor-pointer fr:rounded-full fr:border-2 fr:p-0",
                same(swatch.hex) ? "fr:border-text" : "fr:border-transparent",
                FOCUS_CLASS,
              )}
              style={{ backgroundColor: swatch.hex }}
            />
          ))}
        </div>
      </div>
    </Popover>
  );
}

const CHOICE_LABEL: Record<Exclude<OverrideChoice, "tier">, string> = {
  on: ROLES_PAGE_WORDS.on,
  off: ROLES_PAGE_WORDS.off,
};

/**
 * A role in a tier, each permission set apart from its tier where it needs
 * to be, one key of `permission_overrides` per pick, so two quick picks on
 * different rows never overwrite each other.
 */
function OverrideList({
  role,
  tier,
  reachHolds,
  lockedReason,
  disabled,
}: {
  role: TieredRole;
  tier: TierRow;
  reachHolds: (permission: string) => boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const updateRole = useUpdateRole();
  const isHidden = useIsPermissionHidden();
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
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((entry) => {
              const row = overrideRow({
                tierPermissions: tier.permissions,
                storedOverride: role.permission_overrides[entry.permission],
                override: overlay.overrideOf(entry.permission),
                permission: entry.permission,
                canGive: reachHolds(entry.permission),
              });
              const options: PickerOption<OverrideChoice>[] = row.choices.map(
                (choice) =>
                  choice === "tier"
                    ? {
                        value: "tier",
                        label: ROLES_PAGE_WORDS.sameAsTier,
                        detail: row.tierHas
                          ? ROLES_PAGE_WORDS.on
                          : ROLES_PAGE_WORDS.off,
                      }
                    : { value: choice, label: CHOICE_LABEL[choice] },
              );
              // On is offered only to who holds it (#4071): said on the row,
              // as the tier page says a switch it can't turn on.
              const onRefused = !lockedReason && !row.choices.includes("on");
              return (
                <Row
                  key={entry.permission}
                  size="compact"
                  title={entry.label}
                  meta={
                    row.setApart || onRefused ? (
                      <>
                        {row.setApart ? (
                          <span className="fr:text-accent-text">
                            {ROLES_PAGE_WORDS.setForRole}
                          </span>
                        ) : null}
                        {row.setApart && onRefused ? " · " : null}
                        {onRefused ? ROLES_PAGE_WORDS.lockedOwn : null}
                      </>
                    ) : undefined
                  }
                  trailing={
                    <SetApartPicker
                      label={`${entry.label} for ${role.name}`}
                      value={row.choice}
                      shown={
                        row.holds ? ROLES_PAGE_WORDS.on : ROLES_PAGE_WORDS.off
                      }
                      setApart={row.setApart}
                      options={options}
                      disabled={
                        disabled ||
                        Boolean(lockedReason) ||
                        overlay.pending === entry.permission
                      }
                      onPick={(choice) =>
                        void overlay.set(
                          entry.permission,
                          overrideFromChoice(choice),
                        )
                      }
                    />
                  }
                />
              );
            })}
          </Group>
        </section>
      ))}
    </>
  );
}

/** The override's value: what the role ends up with, marked in the chapter's colour when set apart. */
function SetApartPicker({
  label,
  value,
  shown,
  setApart,
  options,
  disabled,
  onPick,
}: {
  label: string;
  value: OverrideChoice;
  shown: string;
  setApart: boolean;
  options: readonly PickerOption<OverrideChoice>[];
  disabled: boolean;
  onPick: (choice: OverrideChoice) => void;
}) {
  const marked = options.map((option) =>
    option.value === value && setApart
      ? {
          ...option,
          lead: (
            <span
              aria-hidden="true"
              className="fr:block fr:size-dot fr:rounded-full fr:bg-accent-text"
            />
          ),
        }
      : option,
  );
  return (
    <Picker<OverrideChoice>
      size="chip"
      align="end"
      label={label}
      value={value}
      options={marked}
      says={() => shown}
      disabled={disabled}
      onChange={onPick}
    />
  );
}

/**
 * A role with no tier to follow (outside the tiers, or the President's,
 * which holds everything): one switch per permission, saved as its whole
 * list.
 */
function OwnSwitches({
  data,
  role,
  wildcard,
  lockedReason,
  disabled,
}: {
  data: RolesPageData;
  role: TieredRole;
  wildcard: boolean;
  lockedReason: string | null;
  disabled: boolean;
}) {
  const updateRole = useUpdateRole();
  const holders = useMemo(() => [role], [role]);
  const overlay = usePermissionOverlay(
    holders,
    (holder, next) =>
      updateRole.mutateAsync({ id: holder.id, body: { permissions: next } }),
    (holder, error) => failed(ROLES_PAGE_WORDS.saveFailed(holder.name), error),
  );
  const held = overlay.permissionsOf(role);
  return (
    <PermissionSwitches
      holderName={role.name}
      extra={wildcard ? [] : held}
      isOn={(permission) => wildcard || held.includes(permission)}
      onToggle={(permission, on) => void overlay.toggle(role, permission, on)}
      lockedReason={lockedReason}
      rowLockedReason={(permission, on) =>
        switchLockedReason(data.reach, permission, on, role)
      }
      pendingPermission={
        overlay.pending?.id === role.id ? overlay.pending.permission : null
      }
      disabled={disabled}
    />
  );
}
