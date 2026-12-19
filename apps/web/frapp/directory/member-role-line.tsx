"use client";

import type { ChipCut } from "@repo/hooks";
import type { ChapterRole } from "@repo/hooks/chapter-roles";
import { DIRECTORY_WORDS as WORDS } from "@repo/hooks";
import { roleChipFill } from "@repo/theme/role-tint";
import { Chip } from "../ui/chip";
import { cn } from "../ui/cn";
import { LinkButton } from "../ui/section-header";

/**
 * A member's roles under their name, each in its own colour (Paul,
 * 2026-12-17: "make the roles feel more special ... show the roles up by
 * the user's top title"): their title first as a filled chip, then the rest
 * outlined, folded behind "N more" as Discord's member card folds them. A
 * role with no colour is a plain chip with a hollow dot.
 *
 * The profile popout and the Directory's member pane both draw it, so the
 * roles read the same wherever a member is opened.
 */
export function MemberRoleLine({
  titleRole,
  cut,
  surface,
  onToggle,
}: {
  titleRole: ChapterRole | null;
  cut: ChipCut<ChapterRole>;
  /** What the chips sit on, so the title's fill is flattened over it. */
  surface: string;
  onToggle: (expands: boolean) => void;
}) {
  if (!titleRole && cut.shown.length === 0) return null;
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-1.5 fr:pointer-coarse:gap-x-2 fr:pointer-coarse:gap-y-4.5">
      {titleRole ? (
        <RoleChip
          role={titleRole}
          wash={titleRole.color ? roleChipFill(titleRole.color, surface) : null}
        />
      ) : null}
      {cut.shown.map((role) => (
        <RoleChip key={role.id} role={role} wash={null} />
      ))}
      {cut.toggle ? (
        <LinkButton
          track="member-role-line: more roles"
          size="meta"
          aria-expanded={!cut.toggle.expands}
          onClick={() => onToggle(cut.toggle!.expands)}
        >
          {cut.toggle.expands ? WORDS.moreRoles(cut.hidden) : WORDS.fewerRoles}
        </LinkButton>
      ) : null}
    </div>
  );
}

function RoleChip({ role, wash }: { role: ChapterRole; wash: string | null }) {
  return (
    <Chip
      tint={role.color}
      wash={wash}
      lead={
        <span
          aria-hidden="true"
          className={cn(
            "fr:block fr:size-dot fr:shrink-0 fr:rounded-full",
            role.color ? "fr:bg-current" : "fr:border fr:border-control-edge",
          )}
        />
      }
      className="fr:max-w-full"
    >
      <span className="fr:truncate">{role.name}</span>
    </Chip>
  );
}
