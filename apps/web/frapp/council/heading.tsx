import type { ReactNode } from "react";

/** The title of a page about a council that stands outside the app. */
export function Heading({
  eyebrow,
  title,
  line,
}: {
  /** Who is speaking, when it is Frapp. */
  eyebrow?: string;
  title: string;
  line?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-2">
      {eyebrow ? (
        <p className="fr:m-0 fr:text-meta fr:font-semibold fr:text-accent-primary">
          {eyebrow}
        </p>
      ) : null}
      <h1 className="fr:m-0 fr:text-display fr:font-bold fr:text-text">
        {title}
      </h1>
      {line ? (
        <p className="fr:m-0 fr:text-body fr:wrap-anywhere fr:text-text-muted">
          {line}
        </p>
      ) : null}
    </div>
  );
}
