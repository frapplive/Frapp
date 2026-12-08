/**
 * A page under another names itself on its content's first line, since its
 * header shows where it came from (`PaneHeader`'s `back`), as the event
 * page does (R3Task, R3Event).
 */
export function PageTitle({ title, meta }: { title: string; meta?: string }) {
  return (
    <div className="fr:flex fr:flex-col fr:gap-1">
      <p aria-hidden="true" className="fr:m-0 fr:text-display fr:text-text">
        {title}
      </p>
      {meta ? <p className="fr:m-0 fr:text-label fr:text-text-muted">{meta}</p> : null}
    </div>
  );
}
