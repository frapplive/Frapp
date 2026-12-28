"use client";

import type { ReactNode } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  nameCardLine,
  ownCardRoles,
  ownCardStatus,
  nameCardColour,
} from "@repo/hooks/name-card";
import {
  OWN_PROFILE_WORDS as WORDS,
  type OwnProfile,
} from "@repo/hooks/own-profile";
import { NameCard } from "@repo/ui/web/name-card";
import { ownStatusEntries, type useOwnStatus } from "../shell/own-status";
import { cn } from "../ui/cn";
import { Face } from "@repo/ui/web/face";
import { Menu, type MenuEntry } from "@repo/ui/web/menu";
import { PART_PRESS_CLASS } from "@repo/ui/web/card-press";
import { pressAttributes } from "@repo/ui/web/press-name";
import { Symbol } from "@repo/ui/web/symbol";

/** Your own name card: your photo opens its menu, your status its menu, and your roles the whole list. */
export function OwnNameCard({
  profile,
  own,
  isAlumni,
  roles,
  canAddRole,
  photoEntries,
  onCustomStatus,
  onRoles,
}: {
  profile: OwnProfile;
  own: ReturnType<typeof useOwnStatus>;
  isAlumni?: boolean;
  roles: Parameters<typeof ownCardRoles>[0];
  canAddRole: boolean;
  photoEntries: MenuEntry[];
  onCustomStatus: () => void;
  onRoles: () => void;
}) {
  const faces = useMemberDisplayNames();
  const name = profile.displayName ?? "";
  const status = ownCardStatus(own);
  const card = ownCardRoles(roles, canAddRole);
  const statusEntries: MenuEntry[] = [
    ...ownStatusEntries(own.status, own.setStatus),
    "separator",
    {
      label: WORDS.customStatus,
      icon: "edit",
      onSelect: onCustomStatus,
    },
  ];
  return (
    <NameCard
      color={nameCardColour(profile.id)}
      face={
        <Menu
          label={WORDS.changePhoto}
          align="start"
          entries={photoEntries}
          trigger={
            <button
              type="button"
              {...pressAttributes(WORDS.changePhoto)}
              aria-label={WORDS.changePhoto}
              className={cn(PART_PRESS_CLASS, "fr:shrink-0 fr:rounded-full")}
            >
              <Face
                size="card"
                name={name}
                src={profile.photoUrl ?? faces.avatarFor(profile.id)}
                tint={faces.avatarTintFor(profile.id)}
              />
            </button>
          }
        />
      }
      name={name}
      line={nameCardLine({
        isAlumni,
        major: profile.major,
        year: profile.graduationYear,
      })}
      status={
        status && {
          ...status,
          mark: (
            <Symbol
              name="expand"
              size="small"
              className="fr:text-paper-ink-light"
            />
          ),
        }
      }
      bio={profile.bio?.trim()}
      roles={card.roles}
      more={card.more}
      around={{
        status: (drawn: ReactNode) => (
          <Menu
            label={WORDS.status}
            align="start"
            entries={statusEntries}
            trigger={
              <button
                type="button"
                {...pressAttributes(WORDS.setStatus)}
                aria-label={`${WORDS.status}: ${status?.word}`}
                className={cn(PART_PRESS_CLASS, "fr:rounded-chip")}
              >
                {drawn}
              </button>
            }
          />
        ),
        roles: card.opens
          ? (drawn: ReactNode) => (
              <button
                type="button"
                {...pressAttributes(WORDS.roles)}
                aria-label={`${WORDS.roles}: ${
                  roles.map((role) => role.name).join(", ") || WORDS.addRole
                }`}
                onClick={onRoles}
                className={cn(PART_PRESS_CLASS, "fr:rounded-chip")}
              >
                {drawn}
              </button>
            )
          : undefined,
      }}
    />
  );
}
