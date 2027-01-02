"use client";

import { Fragment } from "react";
import {
  DIRECTORY_WORDS as WORDS,
  useMemberDisplayNames,
  type DirectoryOfficeSection,
} from "@repo/hooks";
import { useOfficeList } from "@repo/hooks/office-list";
import { Face } from "@repo/ui/web/face";
import { FaceStack } from "@repo/ui/web/face-stack";
import { Group } from "@repo/ui/web/group";
import { Row, RowArrow } from "@repo/ui/web/row";
import { SectionHeader } from "@repo/ui/web/section-header";
import { LinkButton } from "@repo/ui/web/link-button";
import { Symbol } from "@repo/ui/web/symbol";
import { cn } from "../ui/cn";

/**
 * "Sorted by office" (R8Office): who holds what, by tier, so "who is the
 * Treasurer" needs no search. A row is the office with its dot, then who
 * holds it: one member's face and name, up to three faces and "9 people",
 * or "Nobody yet". One several hold lists them under itself, so the offices
 * around it stay in sight. What is cut is the phone's too
 * (`@repo/hooks/office-list`).
 */
export function OfficeList({
  sections,
  unfolded,
  openId,
  onOpen,
  onUnfold,
}: {
  sections: readonly DirectoryOfficeSection[];
  /** The role whose holders are listed under it. */
  unfolded: string | null;
  /** The member whose card is open. */
  openId: string | null;
  onOpen: (userId: string) => void;
  onUnfold: (roleId: string) => void;
}) {
  const faces = useMemberDisplayNames();
  const list = useOfficeList(sections, {
    onOpen,
    onShowRole: onUnfold,
    unfolded,
  });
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
              <Fragment key={row.role.id}>
                <Row
                  member={row.one?.member.user_id}
                  current={
                    row.one !== null && row.one.member.user_id === openId
                  }
                  expanded={
                    row.faces.length > 0 ? row.holders.length > 0 : undefined
                  }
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
                                tint={faces.avatarTintFor(
                                  holder.member.user_id,
                                )}
                              />
                            ))}
                          </FaceStack>
                          {row.who}
                        </>
                      ) : (
                        row.who
                      )}
                      {row.faces.length > 0 ? (
                        <Symbol
                          name="expand"
                          size="small"
                          className={cn(
                            "fr:motion-safe:transition-transform",
                            row.holders.length > 0 && "fr:rotate-180",
                          )}
                        />
                      ) : row.open ? (
                        <RowArrow />
                      ) : null}
                    </span>
                  }
                  onOpen={row.open}
                />
                {row.holders.map(({ name, member: { user_id: userId } }) => (
                  <Row
                    key={userId}
                    nested
                    member={userId}
                    current={userId === openId}
                    track="Holder of an office"
                    lead={
                      <Face
                        size="small"
                        name={name}
                        src={faces.avatarFor(userId)}
                        tint={faces.avatarTintFor(userId)}
                      />
                    }
                    title={name}
                    trailing={<RowArrow />}
                    onOpen={() => onOpen(userId)}
                  />
                ))}
              </Fragment>
            ))}
          </Group>
        </section>
      ))}
    </>
  );
}
