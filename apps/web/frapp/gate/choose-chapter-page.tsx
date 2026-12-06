"use client";

import { useState } from "react";
import type { ChapterMembershipSummary } from "@repo/hooks";
import { SWITCH_CHAPTER_FAILED } from "@repo/validation";
import { useSelectChapter } from "@/lib/auth/select-chapter";
import { ChapterMark } from "../shell/chapter-mark";
import { Group, Row } from "../ui/row";
import { GateFrame } from "./gate-frame";

export const CHOOSE_CHAPTER_WORDS = {
  title: "Open a chapter",
  failed: SWITCH_CHAPTER_FAILED,
} as const;

/**
 * Which chapter to open, for a member of several with none chosen yet: a
 * new browser whose sign-in named none. One row per chapter, and a press
 * opens it; the gate then carries on with that chapter's own questions.
 * Inside the app the same list opens from Switch chapter.
 */
export function ChooseChapterPage({
  memberships,
}: {
  memberships: readonly ChapterMembershipSummary[];
}) {
  const selectChapter = useSelectChapter();
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  async function open(chapterId: string) {
    if (opening) return;
    setFailed(false);
    setOpening(chapterId);
    const opened = await selectChapter(chapterId);
    if (!opened) {
      setOpening(null);
      setFailed(true);
    }
  }

  return (
    <GateFrame label={CHOOSE_CHAPTER_WORDS.title}>
      <h1 className="fr:text-heading fr:font-semibold">
        {CHOOSE_CHAPTER_WORDS.title}
      </h1>
      <Group>
        {memberships.map((membership) => (
          <Row
            key={membership.chapter_id}
            lead={
              <ChapterMark
                name={membership.chapter.name}
                branding={membership.chapter.branding}
              />
            }
            title={membership.chapter.name}
            meta={membership.chapter.university}
            emphasis={opening === membership.chapter_id ? "read" : "normal"}
            onOpen={() => void open(membership.chapter_id)}
          />
        ))}
      </Group>
      {failed ? (
        <p role="alert" className="fr:text-label fr:text-bad">
          {CHOOSE_CHAPTER_WORDS.failed}
        </p>
      ) : null}
    </GateFrame>
  );
}
