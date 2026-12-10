"use client";

import { Ban, ChevronDown, ChevronRight } from "lucide-react";
import { useChapterRoleColors, useIsPermissionHidden } from "@repo/hooks";
import {
  ROLES_PAGE_WORDS,
  roleHoldersValue,
  type OverrideChoice,
  type RolesPageData,
} from "@repo/hooks/roles-page";
import {
  mayGrant,
  type TieredRole,
  type TierRow,
} from "@repo/hooks/role-tiers";
import { rolesViewState } from "@repo/hooks/roles-view-model";
import {
  roleTierChoices,
  useRoleColorPicker,
  useRoleOverrides,
  useRoleOwnSwitches,
  useRoleView,
} from "@repo/hooks/use-role-view";
import {
  ROLE_NAME_MAX_LENGTH,
  isActiveRole,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { useNetwork } from "@/lib/providers/network-provider";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { Picker, PickerPill, type PickerOption } from "../ui/picker";
import { Popover } from "../ui/popover";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "../ui/section-header";
import { Switch } from "../ui/switch";
import { RowValue } from "./notifications-page";
import {
  ColorDot,
  ConfirmDelete,
  LockedLine,
  PermissionSwitches,
  ViewFallback,
  ViewHead,
  failed,
  menuEntries,
} from "./roles-parts";
import { SavedField, savedOrSaid } from "./saved-field";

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
  const role = data.roles.find((candidate) => candidate.id === roleId) ?? null;
  const state = rolesViewState(data, "roles", role !== null);
  if (state !== "ready" || !role) {
    return (
      <ViewFallback
        state={state}
        data={data}
        head={<ViewHead backTo={ROLES_PAGE_WORDS.title} onBack={onBack} />}
        what="role"
        onBack={onBack}
      />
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
  const { reach, words, hues } = data;
  const { isOffline } = useNetwork();
  const view = useRoleView(data, role, {
    isOffline,
    failed,
    onDeleted: onBack,
  });
  const { everyone, lockedReason, writable, names, membersOpen } = view;

  return (
    <div className="fr:flex fr:flex-col fr:gap-5">
      <ViewHead
        backTo={ROLES_PAGE_WORDS.title}
        onBack={onBack}
        title={role.name}
        lead={<ColorDot hex={hues.get(role.id)} />}
        menu={menuEntries(view.menu)}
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
            () => view.rename(name),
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
              onPick={(tierId) => view.saveQuietly({ tier_id: tierId })}
            />
          }
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.color}
          trailing={
            <ColorPicker
              value={roleColorOrNull(role.color)}
              disabled={!writable || view.saving}
              onPick={(color) => view.saveQuietly({ color })}
            />
          }
        />
        <Row
          size="compact"
          title={ROLES_PAGE_WORDS.members}
          onOpen={
            names.length > 0
              ? () => view.setMembersOpen(!membersOpen)
              : undefined
          }
          trailing={
            <>
              <RowValue>{roleHoldersValue(view.count, names)}</RowValue>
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
          title={view.mentionWords}
          trailing={
            <Switch
              label={view.mentionWords}
              checked={role.mentionable}
              disabled={!writable || view.saving}
              onCheckedChange={(on) => view.saveQuietly({ mentionable: on })}
            />
          }
        />
        {role.system_key ? null : (
          <Row
            size="compact"
            title={ROLES_PAGE_WORDS.nonChapterBusiness}
            meta={view.pickableMeta}
            trailing={
              <Switch
                label={ROLES_PAGE_WORDS.nonChapterBusiness}
                checked={role.self_assignable}
                disabled={view.pickableDisabled}
                onCheckedChange={(on) =>
                  view.saveQuietly({ self_assignable: on })
                }
              />
            }
          />
        )}
      </Group>
      {view.tier && !view.wildcard ? (
        <OverrideList
          role={role}
          tier={view.tier}
          reachHolds={(permission) => mayGrant(reach, permission)}
          lockedReason={lockedReason}
          disabled={isOffline}
        />
      ) : (
        <OwnSwitches
          data={data}
          role={role}
          wildcard={view.wildcard}
          lockedReason={lockedReason}
          disabled={isOffline}
        />
      )}
      <ConfirmDelete
        open={view.confirming}
        onOpenChange={view.setConfirming}
        words={view.confirmWords}
        onConfirm={view.remove}
      />
    </div>
  );
}

/** The role's tier, as a picker (`roleTierChoices`). */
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
  const choices = roleTierChoices(data, role);
  return (
    <Picker<string>
      size="chip"
      align="end"
      label={data.words.Singular}
      value={choices.value}
      options={choices.options}
      disabled={disabled || choices.options.length < 2}
      onChange={(next) => onPick(choices.tierIdOf(next))}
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
  const { open, setOpen, swatches, pick, same } = useRoleColorPicker(
    value,
    onPick,
    useChapterRoleColors(),
  );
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

/**
 * A role in a tier (`useRoleOverrides`): each permission with what the role
 * ends up with, and a picker of the three answers.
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
  const { groups, rowOf, pending, pick } = useRoleOverrides(role, tier, {
    reachHolds,
    isHidden: useIsPermissionHidden(),
    lockedReason,
    failed,
  });
  return (
    <>
      {groups.map((group) => (
        <section key={group.label} className="fr:flex fr:flex-col fr:gap-1">
          <SectionHeader title={group.label} />
          <Group>
            {group.entries.map((entry) => {
              const row = rowOf(entry.permission);
              return (
                <Row
                  key={entry.permission}
                  size="compact"
                  title={entry.label}
                  meta={
                    row.setApart || row.onRefused ? (
                      <>
                        {row.setApart ? (
                          <span className="fr:text-accent-text">
                            {ROLES_PAGE_WORDS.setForRole}
                          </span>
                        ) : null}
                        {row.setApart && row.onRefused ? " · " : null}
                        {row.onRefused ? ROLES_PAGE_WORDS.lockedOwn : null}
                      </>
                    ) : undefined
                  }
                  trailing={
                    <SetApartPicker
                      label={`${entry.label} for ${role.name}`}
                      value={row.choice}
                      shown={row.shown}
                      setApart={row.setApart}
                      options={row.options}
                      disabled={
                        disabled ||
                        Boolean(lockedReason) ||
                        pending === entry.permission
                      }
                      onPick={(choice) => pick(entry.permission, choice)}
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

/** A role with no tier to follow: one switch per permission (`useRoleOwnSwitches`). */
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
  return (
    <PermissionSwitches
      {...useRoleOwnSwitches(data, role, {
        wildcard,
        lockedReason,
        disabled,
        failed,
      })}
    />
  );
}
