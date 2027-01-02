import { useState } from "react";
import { useListChapters } from "@repo/hooks";
import { SHELL_WORDS, SWITCH_CHAPTER_FAILED } from "@repo/validation";
import { useAuthSession } from "@/lib/auth-session";
import { confirmDropUploads } from "@/lib/backwork/session";
import { useSelectChapter } from "@/lib/select-chapter";
import { tenantRowBody } from "@repo/hooks/tenant-kind";
import { color } from "@repo/theme/phone";
import { ChapterMark } from "@repo/ui/phone/chapter-mark";
import { Group } from "@repo/ui/phone/group";
import { Row } from "@repo/ui/phone/row";
import { Sheet } from "@repo/ui/phone/sheet";
import { Symbol } from "@repo/ui/phone/symbol";
import { errorToast } from "@repo/ui/phone/toast";

/**
 * The member's chapters and councils, and going from one to another. They
 * stay where they are: the Chapter tab turns into the one they picked.
 */
export function useSwitchChapter() {
  const { chapterId } = useAuthSession();
  const chapters = useListChapters();
  const select = useSelectChapter();
  const [opening, setOpening] = useState(false);
  const memberships = Array.isArray(chapters.data) ? chapters.data : [];
  const to = async (id: string) => {
    if (opening || !(await confirmDropUploads("switch"))) return;
    setOpening(true);
    const opened = await select(id);
    setOpening(false);
    if (!opened) errorToast({ line: SWITCH_CHAPTER_FAILED });
  };
  return { memberships, current: chapterId, to };
}

/** The pick: a sheet of them, with a check on the one that is open. */
export function SwitchChapterSheet({
  open,
  onClose,
  chapters: { memberships, current, to },
}: {
  open: boolean;
  onClose: () => void;
  chapters: ReturnType<typeof useSwitchChapter>;
}) {
  const pick = async (id: string) => {
    if (id !== current) await to(id);
    onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={SHELL_WORDS.switchChapter}>
      <Group>
        {memberships.map((membership) => {
          const on = membership.chapter_id === current;
          return (
            <Row
              key={membership.chapter_id}
              lead={
                <ChapterMark
                  name={membership.chapter.name}
                  branding={membership.chapter.branding}
                />
              }
              title={membership.chapter.name}
              meta={tenantRowBody(membership) || undefined}
              current={on}
              trailing={
                on ? <Symbol name="check" tint={color.text} /> : undefined
              }
              onOpen={() => void pick(membership.chapter_id)}
            />
          );
        })}
      </Group>
    </Sheet>
  );
}
