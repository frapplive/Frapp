"use client";

import { useAskThreadRows } from "@repo/hooks";
import { ASK_THREADS_COPY } from "@repo/validation";
import { useAskHost } from "../ask/ask-host";
import { FrappIntelligenceMark } from "../ask/wordmark";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import {
  useShellPanel,
  useShellPanelView,
  type ShellPanel,
} from "./shell-panel";
import { ElbowRow } from "./thread-rows";

/** How many of the member's threads sit under the row (#8548). */
const SHOWN = 3;

/**
 * Frapp Intelligence in the chat list, over the channels (#8548): its mark,
 * which starts a new thread, and the member's latest threads under it, drawn
 * as a channel's threads are. A member without it has none of this.
 *
 * What the panel beside the page shows is held in grey, never the chapter's
 * colour, which stays on the page's own row: a thread's row for that thread,
 * and the mark for a new thread, All threads, or a thread too old to be here.
 *
 * A thread's name is the member's own words, so its press is recorded under
 * a fixed one.
 */
export function AskRows() {
  const panel = useShellPanel();
  if (useAskHost()?.access !== "yes" || !panel) return null;
  return <Rows panel={panel} />;
}

function Rows({ panel }: { panel: ShellPanel }) {
  const view = useShellPanelView();
  const { rows } = useAskThreadRows({ enabled: true });
  const threads = rows.slice(0, SHOWN);
  const lit = view?.kind === "thread" ? view.key : null;
  const markHeld =
    view !== null &&
    view.kind !== "new" &&
    !threads.some((thread) => thread.key === lit);
  return (
    <div
      className="fr:flex fr:shrink-0 fr:flex-col fr:pb-1"
      // A right click here isn't the channel list's (its filters).
      onContextMenu={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        aria-label={ASK_THREADS_COPY.row}
        aria-current={markHeld ? "true" : undefined}
        {...pressAttributes("Frapp Intelligence row")}
        onClick={() => panel.startThread()}
        className={cn(
          "fr:flex fr:h-nav-row-dense fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:rounded-control fr:border-0 fr:px-3 fr:text-left",
          markHeld ? "fr:bg-held" : "fr:bg-transparent fr:hover:bg-fill-hover",
          FOCUS_CLASS,
        )}
      >
        <FrappIntelligenceMark size="body" />
      </button>
      {threads.length > 0 ? (
        <ul
          aria-label={ASK_THREADS_COPY.rowsLabel}
          className="fr:m-0 fr:flex fr:list-none fr:flex-col fr:p-0"
        >
          {threads.map((thread, index) => (
            <ElbowRow
              key={thread.key}
              lead="channel"
              last={index === threads.length - 1}
              state={thread.key === lit ? "held" : "read"}
              aria-current={thread.key === lit ? "true" : undefined}
              {...pressAttributes("Frapp Intelligence thread")}
              onClick={() => panel.openThread(thread)}
            >
              <span className="fr:min-w-0 fr:flex-1 fr:truncate">
                <EmojiText text={thread.title} />
              </span>
            </ElbowRow>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
