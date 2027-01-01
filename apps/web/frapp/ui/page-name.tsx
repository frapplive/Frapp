/**
 * A page's name, large over what it holds, for a pane whose header says where
 * its back arrow goes. The header's heading already says it aloud.
 */
export function PageName({
  title,
  line,
}: {
  title: string;
  line?: string | null;
}) {
  return (
    <div className="fr:flex fr:min-w-0 fr:flex-col fr:gap-1 fr:wrap-anywhere">
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {title}
      </p>
      {line ? (
        <p className="fr:m-0 fr:text-label fr:text-text-muted">{line}</p>
      ) : null}
    </div>
  );
}
