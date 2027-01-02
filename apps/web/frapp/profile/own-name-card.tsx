"use client";

import { useState, type ReactNode } from "react";
import { useMemberDisplayNames } from "@repo/hooks";
import {
  nameCardLine,
  ownCardChips,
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

/** Your own name card: your photo opens its menu, your status its menu, and the last of your roles the rest of them, or Add role. */
export function OwnNameCard({
  profile,
  own,
  isAlumni,
  roles,
  photoEntries,
  onCustomStatus,
  onAddRole,
}: {
  profile: OwnProfile;
  own: ReturnType<typeof useOwnStatus>;
  isAlumni?: boolean;
  roles: Parameters<typeof ownCardChips>[0]["held"];
  photoEntries: MenuEntry[];
  onCustomStatus: () => void;
  /** Absent when you may give yourself no role. */
  onAddRole?: () => void;
}) {
  const faces = useMemberDisplayNames();
  const name = profile.displayName ?? "";
  const status = ownCardStatus(own);
  const [rolesOpen, setRolesOpen] = useState(false);
  const { roles: chips, more } = ownCardChips({
    held: roles,
    open: rolesOpen,
    canAdd: onAddRole !== undefined,
  });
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
      roles={chips}
      more={more?.label}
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
        more: (chip: ReactNode) => (
          <button
            type="button"
            {...pressAttributes(
              more?.does === "add"
                ? WORDS.addRole
                : "own-name-card: more roles",
            )}
            aria-expanded={more?.does === "add" ? undefined : rolesOpen}
            onClick={
              more?.does === "add"
                ? onAddRole
                : () => setRolesOpen(more?.does === "open")
            }
            className={cn(PART_PRESS_CLASS, "fr:rounded-full")}
          >
            {chip}
          </button>
        ),
      }}
    />
  );
}
