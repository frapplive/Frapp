"use client";

import type { TaskPayload } from "@repo/chat-core/cards";
import { TASK_ACTION_LABELS } from "@repo/hooks";
import { useChatTaskCard } from "@repo/hooks/use-chat-task-card";
import { CHAT_CARD_WORDS } from "@repo/validation";
import { ChatCard } from "@repo/ui/web/chat-card";
import { taskPagePath } from "../tasks/task-paths";
import { Button } from "../ui/button";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { errorToast } from "../ui/toast";
import { usePaidWriteHold } from "./chapter-modules";
import { CardLine, CardLink, CardTitle, CardType } from "../ui/message-card";
import type { RowKit } from "./row-kit";

/**
 * A task posted in a conversation (R6Cards), and the one step the viewer can
 * take from here (`useChatTaskCard`, the rules web and the phone share). What
 * takes more than a press opens the task's page.
 */
export function TaskCard({
  payload,
  confirmed,
  kit,
}: {
  payload: TaskPayload;
  /** The message is on the server: a card still sending takes no action. */
  confirmed: boolean;
  kit: RowKit;
}) {
  const card = useChatTaskCard({
    payload,
    confirmed,
    viewerId: kit.viewerId,
    nameOf: kit.nameOf,
    hold: usePaidWriteHold(),
    onFailed: (line) => errorToast({ line }),
  });

  return (
    <ChatCard>
      <CardType>{card.type}</CardType>
      <CardTitle text={payload.title} />
      <div className="fr:mt-1 fr:flex fr:items-center fr:gap-3">
        <CardLine className="fr:min-w-0 fr:flex-1">
          <EmojiText text={card.assignedTo} />
          {card.due ? (
            <>
              {" · "}
              <span className={cn(card.due.overdue && "fr:text-bad")}>
                {card.due.text}
              </span>
            </>
          ) : null}
          {card.facts ? ` · ${card.facts}` : null}
        </CardLine>
        {card.start ? (
          <Button
            size="small"
            unmet={card.unmet}
            pending={card.pending}
            onClick={card.start}
          >
            {TASK_ACTION_LABELS.start}
          </Button>
        ) : null}
        {card.complete ? (
          <Button
            size="small"
            unmet={card.unmet}
            pending={card.pending}
            onClick={card.complete}
          >
            {TASK_ACTION_LABELS.complete}
          </Button>
        ) : null}
        {card.confirm ? (
          <Button
            size="small"
            unmet={card.unmet}
            pending={card.pending}
            onClick={card.confirm}
          >
            {TASK_ACTION_LABELS.confirm}
          </Button>
        ) : null}
        {card.onPage ? (
          <CardLink href={taskPagePath(payload.task_id)}>
            {CHAT_CARD_WORDS.openTask}
          </CardLink>
        ) : null}
      </div>
    </ChatCard>
  );
}
