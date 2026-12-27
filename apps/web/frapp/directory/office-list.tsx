"use client";

import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { useOfficeList } from "@repo/hooks/office-list";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { Group, Row } from "../ui/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Symbol } from "@repo/ui/web/symbol";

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
                  label={WORDS.showAll(section.rows.length)}
                  track="office-list: show all"
                  size="meta"
                  onClick={showAll}
                />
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
                        <FaceStack>
                          {row.faces.map((holder) => (
                            <Face
                              key={holder.member.user_id}
                              size="small"
                              name={holder.name}
                              src={faces.avatarFor(holder.member.user_id)}
                              tint={faces.avatarTintFor(holder.member.user_id)}
                            />
                          ))}
                        </FaceStack>
                        {row.who}
                      </>
                    ) : (
                      row.who
                    )}
                    {row.open ? <Symbol name="open" size="small" /> : null}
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
