"use client";

import { useRouter } from "next/navigation";
import {
  Check,
  EyeOff,
  ExternalLink,
  MessageSquare,
  Trash2,
} from "lucide-react";
import {
  useClearActivityLinkState,
  useRemoveActivityLink,
  useRestoreActivityLink,
  useSetActivityLinkState,
  type ActivityRow,
} from "@repo/hooks";
import { RowMenu, type RowMenuEntry } from "@/components/shared/row-menu";
import {
  ActivityRowDetail,
  ActivityRowLead,
  ActivityUnreadDot,
} from "./activity-row-lead";
import { IconButton } from "@/components/ui/icon-button";
import { ToastAction } from "@/components/ui/toast";
import { chatDeepLink } from "@/lib/chat/chat-links";
import { useToast } from "@/lib/hooks/use-toast";
import { cn, getErrorMessage } from "@/lib/utils";

type LinkRow = Extract<ActivityRow, { kind: "link" }>;

/**
 * Where "Open in chat" goes: the message the link was posted in. A thread
 * reply opens its thread scrolled to it (#4975).
 */
function linkChatHref(row: LinkRow): string {
  return chatDeepLink({
    channelId: row.link.channel_id,
    threadRootId: row.link.thread_root_id,
    messageId: row.link.message_id,
  });
}

export interface ActivityLinkActions {
  done: (row: LinkRow) => Promise<unknown>;
  hide: (row: LinkRow) => Promise<unknown>;
  remove: (row: LinkRow) => Promise<unknown>;
  /** Clears the member's Done or Hide on a row that carries one (#5809). */
  clear: (row: LinkRow) => Promise<unknown>;
}

/**
 * The link writes with their toasts. Called by the panel, not the row: a
 * remove takes the row off the list at once (optimistically), which unmounts
 * it, and a write's callbacks die with the component that started it, so
 * the "Removed for everyone · Undo" toast has to come from something that
 * stays. Done and Hide mark the row in place (#5809). Each Undo puts back
 * the row as it was, mark included: Done on a hidden row undoes to Hidden.
 */
export function useActivityLinkActions(): ActivityLinkActions {
  const { toast } = useToast();
  const markDone = useSetActivityLinkState("done");
  const hide = useSetActivityLinkState("hidden");
  const clearState = useClearActivityLinkState();
  const remove = useRemoveActivityLink();
  const restore = useRestoreActivityLink();

  const failed = (title: string) => (error: unknown) =>
    toast({
      variant: "destructive",
      title,
      description: getErrorMessage(error, "Try again in a moment."),
    });

  // Each write's own promise, not `mutate`'s per-call callbacks, which a
  // second Done before the first answers would cancel (`useLinkWrite`).
  type Write = { mutateAsync: (id: string) => Promise<unknown> };
  const act = (
    write: Write,
    row: LinkRow,
    title: string,
    undo: Write,
    failure: string,
  ) =>
    write.mutateAsync(row.link.id).then(
      () =>
        toast({
          title,
          description: row.title,
          action: (
            <ToastAction
              altText={`Undo: ${title}`}
              onClick={() =>
                void undo
                  .mutateAsync(row.link.id)
                  .catch(failed("Couldn't undo"))
              }
            >
              Undo
            </ToastAction>
          ),
        }),
      failed(failure),
    );

  // What puts a row's own mark back, for the Undo of a write that changed it.
  const markOf = (row: LinkRow): Write =>
    row.link.state === "hidden"
      ? hide
      : row.link.state === "done"
        ? markDone
        : clearState;

  return {
    done: (row) =>
      act(
        markDone,
        row,
        "Marked done",
        markOf(row),
        "Couldn't mark the link done",
      ),
    hide: (row) =>
      act(hide, row, "Hidden", markOf(row), "Couldn't hide the link"),
    remove: (row) =>
      act(
        remove,
        row,
        "Removed for everyone",
        restore,
        "Couldn't remove the link",
      ),
    // Undo puts back the mark it cleared.
    clear: (row) =>
      row.link.state === "hidden"
        ? act(clearState, row, "Unhidden", hide, "Couldn't unhide the link")
        : act(
            clearState,
            row,
            "Not done",
            markOf(row),
            "Couldn't change the link",
          ),
  };
}

/**
 * A sign-up link on `/activity` (#3897, `spec/behavior/activity.md` § Links).
 *
 * The row is the link itself: it opens the form in a new tab, the way a link
 * in chat does. Done sits on the row, as GitHub's notifications and Slack's
 * Later put their check, because it is what a member does after filling one
 * in. The rest is in the row's menu (⋯, or a right-click off the link): Hide
 * ("Not chapter business"), Open in chat, and for an officer
 * (`channels:manage`) Remove, which takes it off everyone's list. Each
 * takes the row away at once and offers Undo, since none of them can be seen
 * again from this page.
 */
export function ActivityLinkRow({
  row,
  rowClassName,
  canRemove,
  actions,
  onOpen,
}: {
  row: LinkRow;
  rowClassName: string;
  canRemove: boolean;
  actions: ActivityLinkActions;
  /** The link was opened (a click, or a middle-click to a new tab). */
  onOpen?: (row: LinkRow) => void;
}) {
  const router = useRouter();
  const { link } = row;
  // In a channel's Links list a row keeps the member's Done or Hide, marked
  // on the row, and the same control takes it back (#5809).
  const done = link.state === "done";
  const hidden = link.state === "hidden";

  const entries: RowMenuEntry[] = [
    {
      type: "item",
      key: "hide",
      label: hidden ? "Unhide" : "Hide: not chapter business",
      icon: EyeOff,
      onSelect: () => void (hidden ? actions.clear(row) : actions.hide(row)),
    },
    {
      type: "item",
      key: "chat",
      label: "Open in chat",
      icon: MessageSquare,
      onSelect: () => router.push(linkChatHref(row)),
    },
    ...(canRemove
      ? ([
          { type: "separator", key: "officer" },
          {
            type: "item",
            key: "remove",
            label: "Remove for everyone",
            icon: Trash2,
            destructive: true,
            onSelect: () => void actions.remove(row),
          },
        ] satisfies RowMenuEntry[])
      : []),
  ];

  return (
    <RowMenu entries={entries} label={`More for ${row.title}`}>
      {(menuButton) => (
        <li className="group flex items-center gap-1">
          <a
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            title={link.url}
            className={cn(rowClassName, "min-w-0 flex-1")}
            onClick={() => onOpen?.(row)}
            onAuxClick={(event) => {
              if (event.button === 1) onOpen?.(row);
            }}
          >
            <ActivityUnreadDot unread={row.unread} />
            <ActivityRowLead row={row} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-foreground">
                {row.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </span>
              <ActivityRowDetail row={row} />
            </span>
            <ExternalLink
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
          </a>
          <IconButton
            label={done ? `Not done: ${row.title}` : `Done: ${row.title}`}
            title={done ? "I haven't filled it in" : "I filled it in"}
            aria-pressed={done}
            className={done ? "text-success" : undefined}
            onClick={() => void (done ? actions.clear(row) : actions.done(row))}
          >
            <Check className="h-4 w-4" aria-hidden="true" />
          </IconButton>
          {menuButton}
        </li>
      )}
    </RowMenu>
  );
}
