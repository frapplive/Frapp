"use client";

import { useState } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import { ROLES_PAGE_WORDS, type RolesPageData } from "@repo/hooks/roles-page";
import { type TieredRole } from "@repo/hooks/role-tiers";
import { useRoleEmail } from "@repo/hooks/use-role-emails";
import { useRoleHolders, type RoleHolder } from "@repo/hooks/use-role-holders";
import {
  type RoleTierChoices,
  type RoleView as RoleModel,
} from "@repo/hooks/use-role-view";
import {
  CONTROL_WORDS,
  LOCKED_WORDS,
  ROLE_NAME_MAX_LENGTH,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { UNCOLORED } from "@repo/theme/paper";
import { Face } from "@repo/ui/web/face";
import { IconButton } from "@repo/ui/web/icon-button";
import { LockedValue } from "@repo/ui/web/locked";
import { Picker } from "@repo/ui/web/picker";
import { Plate, PLATE_PRESS_CLASS, PlateRow } from "@repo/ui/web/plate";
import { Popover } from "@repo/ui/web/popover";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Row } from "@repo/ui/web/row";
import { Switch } from "@repo/ui/web/switch";
import { Symbol } from "@repo/ui/web/symbol";
import { toast } from "@repo/ui/web/toast";
import { RoleColorPicker } from "./role-color";
import { RoleEmailRow } from "./role-email";
import { failed } from "./roles-parts";
import { SavedOnPlate } from "./saved-field";

/**
 * A role on a card of its own color: its name and the color, then who holds
 * it, its email (#6598), its tier and how it can be used, each changed where
 * it stands. What can't be changed says so after its value. The phone's is
 * `apps/mobile/frapp/settings/role-plate.tsx`.
 */
export function RolePlate({
  data,
  role,
  view,
  isOffline,
}: {
  data: RolesPageData;
  role: TieredRole;
  view: RoleModel;
  isOffline: boolean;
}) {
  const { lockedReason } = view;
  const shade = roleColorOrNull(role.color);
  const email = useRoleEmail(role, data.canManage);
  // Nothing else about the President's role changes here, but whoever holds it
  // sets its email.
  const changesEmail = view.wildcard
    ? data.canManage && data.reach.wildcard
    : view.editable;
  return (
    <Plate
      color={data.hues.get(role.id) ?? UNCOLORED}
      writing={!view.nameLocked}
      name={(atClass) => (
        <SavedOnPlate
          at={atClass}
          checkAt="end"
          label={ROLES_PAGE_WORDS.name}
          value={role.name}
          required
          maxLength={ROLE_NAME_MAX_LENGTH}
          disabled={isOffline}
          locked={view.nameLocked}
          onSave={view.rename}
        />
      )}
      end={
        lockedReason ? null : (
          <RoleColorPicker
            value={shade}
            disabled={view.colorHeld}
            onPick={(next) => view.saveQuietly({ color: next })}
          />
        )
      }
    >
      <HeldBy data={data} role={role} writable={view.writable} />
      {email.offered ? (
        <RoleEmailRow
          role={role}
          kept={email}
          isOffline={isOffline}
          mayChange={changesEmail}
          lockedReason={lockedReason}
        />
      ) : null}
      <PlateRow label={data.words.Singular}>
        <TierPicker
          label={data.words.Singular}
          choices={view.tierChoices}
          disabled={isOffline}
          locked={view.tierLocked}
          onPick={(tierId) => view.saveQuietly({ tier_id: tierId })}
        />
      </PlateRow>
      {lockedReason ? (
        <PlateRow label={ROLES_PAGE_WORDS.color}>
          <LockedValue why={lockedReason}>{roleColorLabel(shade)}</LockedValue>
        </PlateRow>
      ) : null}
      <PlateRow label={view.mentionWords}>
        <Switch
          track="role-plate: mention words"
          label={view.mentionWords}
          checked={view.mentionable}
          disabled={isOffline}
          locked={lockedReason}
          onCheckedChange={view.setMentionable}
        />
      </PlateRow>
      {role.system_key ? null : (
        <PlateRow label={ROLES_PAGE_WORDS.nonChapterBusiness}>
          <Switch
            label={ROLES_PAGE_WORDS.nonChapterBusiness}
            checked={view.pickable}
            disabled={isOffline}
            locked={view.pickableLocked}
            onCheckedChange={view.setPickable}
          />
        </PlateRow>
      )}
    </Plate>
  );
}

/** Who holds it: the one by name, or how many, opening the list of them. */
function HeldBy({
  data,
  role,
  writable,
}: {
  data: RolesPageData;
  role: TieredRole;
  writable: boolean;
}) {
  const { value, list } = useRoleHolders(data, role, {
    writable,
    failed,
    toast,
  });
  const [open, setOpen] = useState(false);
  const only = list.length === 1 ? list[0] : undefined;
  return (
    <PlateRow
      label={ROLES_PAGE_WORDS.heldBy}
      value={(atClass) => (
        <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2">
          {only ? <HolderFace holder={only} /> : null}
          <span className={atClass}>{value}</span>
        </span>
      )}
      around={(row) =>
        list.length > 0 ? (
          <Popover
            track="role-plate: held by"
            open={open}
            onOpenChange={setOpen}
            align="end"
            focusPanel
            padded={false}
            label={ROLES_PAGE_WORDS.heldBy}
            trigger={
              <button
                {...pressAttributes("role-plate: held by")}
                type="button"
                aria-label={`${ROLES_PAGE_WORDS.heldBy}, ${value}`}
                aria-haspopup="dialog"
                className={PLATE_PRESS_CLASS}
              >
                {row}
              </button>
            }
          >
            {list.map((holder) => (
              <Row
                key={holder.userId}
                size="compact"
                lead={<HolderFace holder={holder} />}
                title={holder.name}
                trailing={
                  holder.take ? (
                    <IconButton
                      symbol="close"
                      size="small"
                      label={holder.removeLabel}
                      word={CONTROL_WORDS.remove}
                      disabled={holder.taking}
                      onClick={holder.take}
                    />
                  ) : undefined
                }
              />
            ))}
          </Popover>
        ) : (
          row
        )
      }
    >
      {list.length > 0 ? <Symbol name="open" size="small" /> : null}
    </PlateRow>
  );
}

function HolderFace({ holder }: { holder: RoleHolder }) {
  const faces = useMemberDisplayNames();
  return (
    <Face
      size="small"
      name={holder.name}
      src={faces.avatarFor(holder.userId)}
      tint={faces.avatarTintFor(holder.userId)}
    />
  );
}

/** The role's tier, or as a fact where it can't be another. */
function TierPicker({
  label,
  choices,
  disabled,
  locked,
  onPick,
}: {
  label: string;
  choices: RoleTierChoices;
  disabled: boolean;
  locked: string | null;
  onPick: (tierId: string | null) => void;
}) {
  const { value, options, tierIdOf } = choices;
  if (locked) {
    return (
      <LockedValue why={locked}>
        {options.find((option) => option.value === value)?.label ??
          LOCKED_WORDS.notSet}
      </LockedValue>
    );
  }
  return (
    <Picker<string>
      align="end"
      label={label}
      value={value}
      options={options}
      disabled={disabled}
      onChange={(next) => onPick(tierIdOf(next))}
    />
  );
}
