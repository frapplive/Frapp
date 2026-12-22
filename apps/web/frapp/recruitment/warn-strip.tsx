import type { ReactNode } from "react";

/**
 * A strip on top of a prospect's thread that asks for something: a follow-up
 * that is due, or someone else who may be them. The quiet strips that only
 * say where a bid stands are `bid-strip.tsx`'s.
 */
export function WarnStrip({
  symbol,
  lead,
  note,
  action,
}: {
  symbol: ReactNode;
  lead: string;
  note?: string | null;
  /** The one small button that answers it, for a role that may. */
  action?: ReactNode;
}) {
  return (
    <div className="fr:flex fr:flex-wrap fr:items-center fr:gap-x-3 fr:gap-y-2 fr:rounded-group fr:border fr:border-warn-edge fr:bg-warn-wash fr:px-control-inset fr:py-2.5">
      {/* Narrower than a board's column, the button drops under the words. */}
      <div className="fr:flex fr:min-w-board-column fr:flex-1 fr:items-center fr:gap-3">
        <span
          aria-hidden="true"
          className="fr:shrink-0 fr:text-warn fr:[&>svg]:size-icon"
        >
          {symbol}
        </span>
        <p className="fr:m-0 fr:min-w-0 fr:flex-1 fr:text-label fr:text-text">
          <span className="fr:font-semibold">{lead}</span>
          {note ? ` · ${note}` : null}
        </p>
      </div>
      {action ? <span className="fr:ml-auto">{action}</span> : null}
    </div>
  );
}
