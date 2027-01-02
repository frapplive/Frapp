import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ROLES_PAGE_WORDS, type RolesPageData } from "@repo/hooks/roles-page";
import { type TieredRole } from "@repo/hooks/role-tiers";
import { useRoleHolders, type RoleHolder } from "@repo/hooks/use-role-holders";
import { useRoleEmail } from "@repo/hooks/use-role-emails";
import type { RoleTierChoices, RoleView } from "@repo/hooks/use-role-view";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  LOCKED_WORDS,
  ROLE_NAME_MAX_LENGTH,
  roleColorLabel,
  roleColorOrNull,
} from "@repo/validation";
import { UNCOLORED, paper } from "@repo/theme/paper";
import { space } from "@repo/theme/phone";
import { IconButton } from "@repo/ui/phone/icon-button";
import { AtInset } from "@repo/ui/phone/edge";
import { Face } from "@repo/ui/phone/face";
import { LockedValue } from "@repo/ui/phone/locked";
import { Picker } from "@repo/ui/phone/picker";
import { Plate, PlateRow } from "@repo/ui/phone/plate";
import { pressTag } from "@repo/ui/phone/press-name";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { Switch } from "@repo/ui/phone/switch";
import { Symbol } from "@repo/ui/phone/symbol";
import { toast } from "@repo/ui/phone/toast";
import { RoleColorPicker } from "./role-color";
import { RoleEmail } from "./role-email";
import { failed } from "./roles-parts";
import { SavedOnPlate } from "./saved-field";

/**
 * A role on a card of its own color: its name and the color, then who holds
 * it, its email, its tier and how it can be used, each changed where it
 * stands. What can't be changed says so after its value. Web's is
 * `apps/web/frapp/settings/role-plate.tsx`.
 */
export function RolePlate({
  data,
  role,
  view,
  isOffline,
}: {
  data: RolesPageData;
  role: TieredRole;
  view: RoleView;
  isOffline: boolean;
}) {
  const { lockedReason } = view;
  const shade = roleColorOrNull(role.color);
  const email = useRoleEmail(role, data.canManage);
  return (
    <AtInset>
      <Plate
        color={data.hues.get(role.id) ?? UNCOLORED}
        writing={!view.nameLocked}
        name={(at) => (
          <SavedOnPlate
            at={at}
            role="displaySmall"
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
          <RoleEmail
            data={data}
            role={role}
            view={view}
            kept={email}
            isOffline={isOffline}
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
            <LockedValue why={lockedReason}>
              {roleColorLabel(shade)}
            </LockedValue>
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
    </AtInset>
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
    <>
      <PlateRow
        label={ROLES_PAGE_WORDS.heldBy}
        value={(at) => (
          <View style={styles.holder}>
            {only ? <HolderFace holder={only} /> : null}
            <Text {...at} style={[at.style, styles.shrinks]}>
              {value}
            </Text>
          </View>
        )}
        around={(row) =>
          list.length > 0 ? (
            <Pressable
              {...pressTag("role-plate: held by")}
              accessibilityRole="button"
              accessibilityLabel={`${ROLES_PAGE_WORDS.heldBy}, ${value}`}
              onPress={() => setOpen(true)}
            >
              {row}
            </Pressable>
          ) : (
            row
          )
        }
      >
        {list.length > 0 ? (
          <Symbol name="open" size="small" tint={paper.inkLight} />
        ) : null}
      </PlateRow>
      <Sheet
        track="role-plate: held by"
        open={open && list.length > 0}
        onClose={() => setOpen(false)}
        title={ROLES_PAGE_WORDS.heldBy}
      >
        <Group>
          {list.map((holder) => (
            <Row
              key={holder.userId}
              size="base"
              lead={<HolderFace holder={holder} />}
              title={holder.name}
              trailing={
                holder.take && !holder.taking ? (
                  <IconButton
                    track="role-plate: remove"
                    size="small"
                    symbol="close"
                    label={holder.removeLabel}
                    onPress={holder.take}
                  />
                ) : undefined
              }
            />
          ))}
        </Group>
      </Sheet>
    </>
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
      size="small"
      label={label}
      value={value}
      options={options}
      disabled={disabled}
      onChange={(next) => onPick(tierIdOf(next))}
    />
  );
}

const styles = StyleSheet.create({
  holder: { flexDirection: "row", alignItems: "center", gap: space[2] },
  shrinks: { flexShrink: 1 },
});
