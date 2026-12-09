"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import {
  DIRECTORY_WORDS as WORDS,
  OFFICE_PREVIEW_COUNT,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";

/** How many faces a role held by several shows before its count. */
const FACES_SHOWN = 3;

/**
 * "Sorted by office" (R8Office): who holds what, by tier, so "who is the
 * Treasurer" needs no search. A row is the office with its dot, then who
 * holds it: one member's face and name, up to three faces and "9 people",
 * or "Nobody yet". The top tier shows in full; the rest are cut, with
 * "Show all N" in their heading. Opening a row held by one person opens
 * them; held by several, it narrows the list to that role's holders.
 */
export function OfficeList({
  sections,
  onOpen,
  onShowRole,
}: {
  sections: readonly DirectoryOfficeSection[];
  onOpen: (userId: string) => void;
  onShowRole: (roleId: string) => void;
}) {
  const faces = useMemberDisplayNames();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  return (
    <>
      {sections.map((section) => {
        const whole = !section.cut || opened.has(section.key);
        const shown = whole
          ? section.rows
          : section.rows.slice(0, OFFICE_PREVIEW_COUNT);
        const cuts = section.cut && section.rows.length > OFFICE_PREVIEW_COUNT;
        return (
          <section key={section.key} className="fr:flex fr:flex-col fr:gap-2">
            <SectionHeader
              title={section.title}
              count={section.rows.length}
              action={
                cuts && !whole ? (
                  <LinkButton
                    size="meta"
                    onClick={() =>
                      setOpened((current) => new Set([...current, section.key]))
                    }
                  >
                    {WORDS.showAll(section.rows.length)}
                  </LinkButton>
                ) : undefined
              }
            />
            <Group aria-label={section.title}>
              {shown.map(({ role, holders }) => {
                const one = holders.length === 1 ? holders[0]! : null;
                const open = one
                  ? () => onOpen(one.member.user_id)
                  : holders.length > 1
                    ? () => onShowRole(role.id)
                    : undefined;
                return (
                  <Row
                    key={role.id}
                    lead={
                      <span
                        aria-hidden="true"
                        className="fr:size-dot fr:rounded-full fr:bg-text-faint"
                      />
                    }
                    title={role.name}
                    trailing={
                      <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted">
                        {one ? (
                          <>
                            <Face
                              size="small"
                              name={one.name}
                              src={faces.avatarFor(one.member.user_id)}
                              tint={faces.avatarTintFor(one.member.user_id)}
                            />
                            <span className="fr:truncate fr:text-text">
                              {one.name}
                            </span>
                          </>
                        ) : holders.length > 1 ? (
                          <>
                            <span className="fr:flex fr:-space-x-1.5">
                              {holders.slice(0, FACES_SHOWN).map((holder) => (
                                <Face
                                  key={holder.member.user_id}
                                  size="small"
                                  name={holder.name}
                                  src={faces.avatarFor(holder.member.user_id)}
                                  tint={faces.avatarTintFor(
                                    holder.member.user_id,
                                  )}
                                />
                              ))}
                            </span>
                            {WORDS.people(holders.length)}
                          </>
                        ) : (
                          WORDS.nobodyYet
                        )}
                        {open ? (
                          <ChevronRight
                            aria-hidden="true"
                            className="fr:size-icon-small"
                          />
                        ) : null}
                      </span>
                    }
                    onOpen={open}
                  />
                );
              })}
            </Group>
          </section>
        );
      })}
    </>
  );
}
