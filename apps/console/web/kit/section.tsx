import { Children, type ReactNode } from "react";

/**
 * A titled, raised group of rows. With no rows it is not drawn at all: no
 * title over nothing, and no line saying that nothing is here.
 */
export function Section({ title, children }: { title: string; children?: ReactNode }) {
  if (Children.toArray(children).length === 0) return null;
  return (
    <section className="st" aria-label={title}>
      <h2 className="sec">{title}</h2>
      <div className="grp">{children}</div>
    </section>
  );
}
