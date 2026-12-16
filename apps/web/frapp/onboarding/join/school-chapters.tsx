"use client";

import { useMySchoolChapters } from "@repo/hooks";
import { JOIN_WORDS } from "@repo/validation";
import { Face } from "../../ui/face";
import { Group, Row } from "../../ui/row";

/**
 * Your school's chapters on the no-chapter page (`N-InviteStates`' "Signed
 * in, no chapter", #7767): after the invites, the live chapters already on
 * Frapp at the person's school, so a brother can't start a second one by
 * accident. Each row is the chapter's name and its member count, never a
 * member's name. Joining takes an invite, so a row opens Paste a link
 * (`onAsk`) under the line that says to ask for one.
 *
 * Nothing at all while it loads, fails or finds none: the group is a hint,
 * and the page's own buttons stay where they were.
 */
export function SchoolChapters({
  enabled = true,
  onAsk,
}: {
  enabled?: boolean;
  onAsk: () => void;
}) {
  const chapters = useMySchoolChapters({ enabled });
  const rows = enabled && !chapters.isError ? (chapters.data ?? []) : [];
  if (rows.length === 0) return null;

  return (
    <section
      aria-label={JOIN_WORDS.schoolChapters}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <Group>
        {rows.map((chapter) => (
          <Row
            key={chapter.id}
            lead={<Face name={chapter.name} shape="thing" />}
            title={chapter.name}
            meta={JOIN_WORDS.schoolChapterLine(chapter.member_count)}
            onOpen={onAsk}
          />
        ))}
      </Group>
      <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
        {JOIN_WORDS.askForInvite}
      </p>
    </section>
  );
}
