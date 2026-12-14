"use client";

import { Bookmark, MessagesSquare } from "lucide-react";
import { MORE_PANE_WORDS } from "@repo/validation";
import { cn } from "../ui/cn";
import { FOCUS_CLASS } from "../ui/focus";
import { useOpenChannel, type AskablePane } from "./open-channel";

const LIST_ROW_CLASS =
  "fr:flex fr:h-nav-row-dense fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:gap-2.5 fr:rounded-control fr:border-0 fr:bg-transparent fr:px-3 fr:text-left fr:text-body fr:text-text-muted fr:hover:bg-fill-hover";

const LISTS: readonly {
  pane: Extract<AskablePane, "saved" | "threads">;
  label: string;
  Icon: typeof Bookmark;
}[] = [
  { pane: "saved", label: MORE_PANE_WORDS.saved, Icon: Bookmark },
  { pane: "threads", label: MORE_PANE_WORDS.threads, Icon: MessagesSquare },
];

/**
 * The member's own lists at the top of the chat rail and of Messages'
 * list (#7899; Paul's pick,
 * 12-14, as Slack's sidebar opens with Threads and Saved): Saved and
 * Threads, each opening beside the conversation on screen. They are the
 * member's, not any one conversation's, so they left a direct
 * conversation's ⋯ and a channel's details for here.
 */
export function YourLists({ channelId }: { channelId: string | null }) {
  const { askPane } = useOpenChannel();
  if (!channelId) return null;
  return (
    <nav aria-label={MORE_PANE_WORDS.lists} className="fr:flex fr:flex-col">
      {LISTS.map(({ pane, label, Icon }) => (
        <button
          key={pane}
          type="button"
          onClick={() => askPane(channelId, pane)}
          className={cn(LIST_ROW_CLASS, FOCUS_CLASS)}
        >
          <Icon
            aria-hidden="true"
            className="fr:size-icon-small fr:shrink-0 fr:text-text-faint"
          />
          <span className="fr:min-w-0 fr:flex-1 fr:truncate">{label}</span>
        </button>
      ))}
    </nav>
  );
}
