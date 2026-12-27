"use client";

import { useState } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import { ROLES_PAGE_WORDS, type RolesPageData } from "@repo/hooks/roles-page";
import { type TieredRole } from "@repo/hooks/role-tiers";
import { useRoleHolders, type RoleHolder } from "@repo/hooks/use-role-holders";
import {
  roleTierChoices,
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
import { Face } from "../ui/face";
import { IconButton } from "../ui/icon-button";
import { LockedValue } from "../ui/locked";
import { PLATE_FOCUS_CLASSES } from "../ui/on-plate";
import { Picker } from "../ui/picker";
import { Plate, PlateRow } from "../ui/plate";
import { Popover } from "../ui/popover";
import { pressAttributes } from "../ui/press-name";
import { Row } from "../ui/row";
import { Switch } from "../ui/switch";
import { S } from "../ui/symbol";
import { toast } from "../ui/toast";
import { RoleColorPicker } from "./role-color";
import { failed } from "./roles-parts";
import { SavedOnPlate } from "./saved-field";

/**
 * A role on a card of its own color: its name and the color, then who holds
 * it, its tier and how it can be used, each changed where it stands. What
 * can't be changed says so after its value. The phone's is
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
      <PlateRow label={data.words.Singular}>
        <TierPicker
          data={data}
          role={role}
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

const HELD_BY_CLASS = `fr:block fr:w-full fr:cursor-pointer fr:rounded-tile fr:border-0 fr:bg-transparent fr:p-0 fr:text-left ${PLATE_FOCUS_CLASSES.rest}`;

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
            padded={false}
            label={ROLES_PAGE_WORDS.heldBy}
            trigger={
              <button
                {...pressAttributes("role-plate: held by")}
                type="button"
                aria-label={`${ROLES_PAGE_WORDS.heldBy}, ${value}`}
                aria-haspopup="dialog"
                className={HELD_BY_CLASS}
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
                      size="small"
                      label={holder.removeLabel}
                      word={CONTROL_WORDS.remove}
                      disabled={holder.taking}
                      onClick={holder.take}
                    >
                      <S.close aria-hidden="true" />
                    </IconButton>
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
      {list.length > 0 ? (
        <S.open aria-hidden="true" className="fr:size-icon-small" />
      ) : null}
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

/** The role's tier (`roleTierChoices`), or the only one it can be in. */
function TierPicker({
  data,
  role,
  disabled,
  locked,
  onPick,
}: {
  data: RolesPageData;
  role: TieredRole;
  disabled: boolean;
  locked: string | null;
  onPick: (tierId: string | null) => void;
}) {
  const { value, options, tierIdOf } = roleTierChoices(data, role);
  if (locked || options.length < 2) {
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
      label={data.words.Singular}
      value={value}
      options={options}
      disabled={disabled}
      onChange={(next) => onPick(tierIdOf(next))}
    />
  );
}
