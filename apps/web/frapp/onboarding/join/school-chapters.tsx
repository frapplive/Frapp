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
 * (`onAsk`, which also focuses the field when it's already open) under the
 * line that says to ask for one. A chapter that already sent the person an
 * invite is left out (`invitedChapterIds`): its Join is above.
 *
 * The page holds on its placeholder until this answer is in
 * (`useSchoolChaptersPending`), so the group draws with the page's buttons
 * instead of pushing them down after. Nothing at all when it fails or finds
 * none: the group is a hint.
 */
export function SchoolChapters({
  enabled = true,
  invitedChapterIds = [],
  onAsk,
}: {
  enabled?: boolean;
  /** Chapters with an invite waiting on the page, shown there instead. */
  invitedChapterIds?: readonly string[];
  onAsk: () => void;
}) {
  const chapters = useMySchoolChapters({ enabled });
  const rows =
    enabled && !chapters.isError
      ? (chapters.data ?? []).filter(
          (chapter) => !invitedChapterIds.includes(chapter.id),
        )
      : [];
  if (rows.length === 0) return null;

  return (
    <section
      aria-label={JOIN_WORDS.schoolChapters}
      className="fr:flex fr:flex-col fr:gap-2"
    >
      <Group>
        {rows.map((chapter) => {
          const line = JOIN_WORDS.schoolChapterLine(chapter.member_count);
          return (
            <Row
              key={chapter.id}
              lead={<Face name={chapter.name} shape="thing" />}
              title={chapter.name}
              meta={line}
              label={`${chapter.name}, ${line}. ${JOIN_WORDS.askForInvite}`}
              onOpen={onAsk}
            />
          );
        })}
      </Group>
      <p className="fr:m-0 fr:text-center fr:text-meta fr:text-text-muted">
        {JOIN_WORDS.askForInvite}
      </p>
    </section>
  );
}

/**
 * Whether the page should keep holding for the school group's answer: the
 * same query as `SchoolChapters` (one request), so the group is there when
 * the page's buttons first draw. A failure counts as an answer.
 */
export function useSchoolChaptersPending(enabled: boolean): boolean {
  const chapters = useMySchoolChapters({ enabled });
  return enabled && chapters.isPending;
}
