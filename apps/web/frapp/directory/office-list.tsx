"use client";

import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { useOfficeList } from "@repo/hooks/office-list";
import { Face } from "../ui/face";
import { Group, Row } from "../ui/row";
import { LinkButton, SectionHeader } from "../ui/section-header";
import { S } from "../ui/symbol";

/**
 * "Sorted by office" (R8Office): who holds what, by tier, so "who is the
 * Treasurer" needs no search. A row is the office with its dot, then who
 * holds it: one member's face and name, up to three faces and "9 people",
 * or "Nobody yet". What is cut, and what a row opens, is the phone's too
 * (`@repo/hooks/office-list`).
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
  const list = useOfficeList(sections, { onOpen, onShowRole });
  return (
    <>
      {list.map(({ section, showAll, rows }) => (
        <section key={section.key} className="fr:flex fr:flex-col fr:gap-2">
          <SectionHeader
            title={section.title}
            count={section.rows.length}
            action={
              showAll ? (
                <LinkButton
                  track="office-list: show all"
                  size="meta"
                  onClick={showAll}
                >
                  {WORDS.showAll(section.rows.length)}
                </LinkButton>
              ) : undefined
            }
          />
          <Group aria-label={section.title}>
            {rows.map((row) => (
              <Row
                key={row.role.id}
                member={row.one?.member.user_id}
                lead={
                  <span
                    aria-hidden="true"
                    className="fr:size-dot fr:rounded-full fr:bg-text-faint"
                  />
                }
                title={row.role.name}
                trailing={
                  <span className="fr:flex fr:min-w-0 fr:items-center fr:gap-2 fr:text-meta fr:text-text-muted">
                    {row.one ? (
                      <>
                        <Face
                          size="small"
                          name={row.one.name}
                          src={faces.avatarFor(row.one.member.user_id)}
                          tint={faces.avatarTintFor(row.one.member.user_id)}
                        />
                        <span className="fr:truncate fr:text-text">
                          {row.who}
                        </span>
                      </>
                    ) : row.faces.length > 0 ? (
                      <>
                        <span className="fr:flex fr:-space-x-1.5">
                          {row.faces.map((holder) => (
                            <Face
                              key={holder.member.user_id}
                              size="small"
                              name={holder.name}
                              src={faces.avatarFor(holder.member.user_id)}
                              tint={faces.avatarTintFor(holder.member.user_id)}
                            />
                          ))}
                        </span>
                        {row.who}
                      </>
                    ) : (
                      row.who
                    )}
                    {row.open ? (
                      <S.open
                        aria-hidden="true"
                        className="fr:size-icon-small"
                      />
                    ) : null}
                  </span>
                }
                onOpen={row.open}
              />
            ))}
          </Group>
        </section>
      ))}
    </>
  );
}
