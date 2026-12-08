import type { ReactNode } from "react";
import { chapterInitials } from "@repo/validation";
import { ChapterMark } from "../../shell/chapter-mark";

/**
 * The top of the interest form (R14Signups, R15Recruit "The email check"):
 * the chapter's mark, its name and its school. PNM-facing, so it says
 * "Recruitment", never the chapter's own word for it.
 */
export function PublicHeader({
  chapter,
}: {
  chapter: { name: string; university: string; mark_text: string | null };
}) {
  return (
    <header className="fr:flex fr:flex-col fr:gap-3">
      <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-accent-text">
        Recruitment
      </p>
      <div className="fr:flex fr:items-center fr:gap-4">
        <ChapterMark
          name={chapter.name}
          text={chapter.mark_text ?? chapterInitials(chapter.name)}
          size="large"
        />
        <div className="fr:min-w-0">
          <h1 className="fr:m-0 fr:text-heading fr:text-balance fr:text-text">
            {chapter.name}
          </h1>
          {chapter.university ? (
            <p className="fr:m-0 fr:truncate fr:text-label fr:text-text-muted">
              {chapter.university}
            </p>
          ) : null}
        </div>
      </div>
    </header>
  );
}

/**
 * A page's whole answer in one title and one line: the form isn't here, the
 * link doesn't work, the bid is closed. `children` takes what follows it (a
 * button).
 */
export function PublicNotice({
  title,
  body,
  children,
}: {
  title: string;
  body?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="fr:flex fr:flex-col fr:gap-2" aria-live="polite">
      <h1 className="fr:m-0 fr:text-heading fr:text-text">{title}</h1>
      {body ? (
        <p className="fr:m-0 fr:text-body fr:text-text-muted">{body}</p>
      ) : null}
      {children ? <div className="fr:mt-3">{children}</div> : null}
    </section>
  );
}
