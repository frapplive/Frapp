import type { ReactNode } from "react";

/** A muted line under a group, on its rows' edge. */
export function Footnote({ children }: { children: ReactNode }) {
  return (
    <p className="fr:m-0 fr:px-1 fr:text-meta fr:text-text-muted">{children}</p>
  );
}
