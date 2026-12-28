import type { ReactNode } from "react";

/**
 * Where a notice floats over the top of the messages, so nothing moves as it
 * comes and goes. The live region is always there, because one added with its
 * words already in it isn't announced. Only the notice takes the pointer: the
 * row under the rest of the strip stays pressable.
 */
export function OverMessages({
  role,
  children,
}: {
  role?: "status";
  children: ReactNode;
}) {
  return (
    <div className="fr:relative fr:z-sticky">
      <div
        role={role}
        aria-live="polite"
        className="fr:pointer-events-none fr:absolute fr:inset-x-0 fr:top-2 fr:flex fr:justify-center fr:px-pane-pad fr:*:pointer-events-auto"
      >
        {children}
      </div>
    </div>
  );
}
