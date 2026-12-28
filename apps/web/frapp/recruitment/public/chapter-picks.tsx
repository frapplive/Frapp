import type { PublicInterestForm } from "@repo/hooks";
import { chapterInitials, COUNCIL_FORM_COPY as COPY } from "@repo/validation";
import { ChapterMark } from "@repo/ui/web/chapter-mark";
import { Checkbox } from "@repo/ui/web/checkbox";
import { Group } from "@repo/ui/web/group";
import { SectionHeader } from "@repo/ui/web/section-header";

/**
 * The chapters on a council's form, each a row to tick (#8802, board fm-2).
 * The marks are neutral: the page's one colour is the council's.
 */
export function ChapterPicks({
  chapters,
  picked,
  onChange,
}: {
  chapters: PublicInterestForm["chapters"];
  picked: readonly string[];
  onChange: (picked: string[]) => void;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-1">
      <SectionHeader
        title={COPY.chapters}
        count={picked.length > 0 ? COPY.picked(picked.length) : undefined}
      />
      <Group>
        {chapters.map((chapter) => (
          <div
            key={chapter.id}
            role="listitem"
            className="fr:border-t fr:border-line fr:first:border-t-0 fr:hover:bg-fill-hover"
          >
            <div className="fr:pr-control-inset">
              <Checkbox
                boxAt="end"
                track="interest-form-page: chapter"
                checked={picked.includes(chapter.id)}
                onCheckedChange={(on) =>
                  onChange(
                    on
                      ? [...picked, chapter.id]
                      : picked.filter((id) => id !== chapter.id),
                  )
                }
              >
                <span className="fr:flex fr:items-center fr:gap-3 fr:py-2.5 fr:pl-control-inset">
                  <ChapterMark
                    name={chapter.name}
                    text={chapter.mark_text ?? chapterInitials(chapter.name)}
                    size="wide"
                    tone="neutral"
                  />
                  <span className="fr:min-w-0 fr:flex-1 fr:text-body fr:text-text">
                    {chapter.name}
                  </span>
                </span>
              </Checkbox>
            </div>
          </div>
        ))}
      </Group>
    </section>
  );
}
