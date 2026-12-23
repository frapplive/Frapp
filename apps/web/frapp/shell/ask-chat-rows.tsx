"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import {
  useAsk,
  useAskConversations,
  useOpenAskConversation,
} from "@repo/hooks";
import { readsState } from "@repo/hooks/first-try";
import { useTakesHomePlace } from "@repo/hooks/home-places";
import { ASK_COPY, ASK_HISTORY_COPY } from "@repo/validation";
import { useAskHost } from "../ask/ask-host";
import { useOpenAsk } from "../ask/ask-open";
import { cn } from "../ui/cn";
import { EmojiText } from "../ui/emoji";
import { FOCUS_CLASS } from "../ui/focus";
import { pressAttributes } from "../ui/press-name";
import { errorToast } from "../ui/toast";
import { Wordmark } from "../ui/wordmark";
import { HomePlace } from "./home-place";
import { PAGE_PATHS } from "./pages";
import { IndentedRow } from "./thread-rows";

const WEB_THREAD_LIMIT = 3;

const FI_ROW_BASE_CLASS =
  "fr:flex fr:h-nav-row-dense fr:w-full fr:shrink-0 fr:cursor-pointer fr:items-center fr:rounded-control fr:border-0 fr:px-3 fr:text-left fr:text-body";

const FI_ROW_CURRENT_CLASS = "fr:bg-accent-subtle-bg";
const FI_ROW_PLAIN_CLASS = "fr:bg-transparent fr:hover:bg-fill-hover";

/**
 * Frapp Intelligence's pinned row and up to three latest threads atop the
 * chat list (#8548). Shown for any member who has FI, above every section,
 * whatever the list's filters are, and while channels are loading or failed.
 * Until its reads are in it holds the room it took last time (`HomePlace`).
 */
export function AskChatRows() {
  const access = useAskHost()?.access ?? "no";
  if (!useTakesHomePlace("ask", access)) return null;
  if (access === "yes") return <AskChatRowsInner />;
  return (
    <HomePlace part="ask" state="coming">
      {null}
    </HomePlace>
  );
}

function AskChatRowsInner() {
  const host = useAskHost();
  const pathname = usePathname();
  const { conversationId, threadWorking, open } = useAsk();
  const openAsk = useOpenAsk();
  const list = useAskConversations({ enabled: true });
  const threads = (list.data ?? []).slice(0, WEB_THREAD_LIMIT);
  const showAsk = () => {
    host?.showChat();
    if (pathname !== PAGE_PATHS.ask) host?.setPanel(true);
  };
  const { failure, start } = useOpenAskConversation((chat) => {
    open(chat);
    showAsk();
  });

  const openThreadRow = (id: string) => {
    // Already open, or the open thread has a question in flight: show it
    // without re-fetching or dropping the answer.
    if (id === conversationId || threadWorking) {
      showAsk();
      return;
    }
    void start(id);
  };

  useEffect(() => {
    if (!failure) return;
    const { id, gone } = failure;
    errorToast({
      line: gone ? ASK_HISTORY_COPY.gone : ASK_HISTORY_COPY.openFailed,
      track: "ask-chat-rows: thread didn't open",
      // A deleted thread can't open on a second try.
      retry: gone ? undefined : () => void start(id),
    });
  }, [failure, start]);

  const fiOpen = pathname === PAGE_PATHS.ask || !!host?.panel;
  const openThreadListed =
    fiOpen &&
    !!conversationId &&
    threads.some((row) => row.id === conversationId);
  const rowCurrent = fiOpen && !openThreadListed;

  return (
    <HomePlace part="ask" state={readsState([list])}>
      <div
        className="fr:flex fr:shrink-0 fr:flex-col fr:pb-1"
        onContextMenu={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          {...pressAttributes("frapp intelligence: new thread")}
          aria-label={ASK_COPY.name}
          aria-current={rowCurrent ? "page" : undefined}
          onClick={() => openAsk()}
          className={cn(
            FI_ROW_BASE_CLASS,
            rowCurrent ? FI_ROW_CURRENT_CLASS : FI_ROW_PLAIN_CLASS,
            FOCUS_CLASS,
          )}
        >
          <Wordmark role="body" />
        </button>
        {threads.length > 0 ? (
          <ul
            aria-label={ASK_HISTORY_COPY.title}
            className="fr:flex fr:flex-col"
          >
            {threads.map((thread, index) => {
              const current = fiOpen && thread.id === conversationId;
              return (
                <IndentedRow
                  key={thread.id}
                  isLast={index === threads.length - 1}
                  state={current ? "current" : "read"}
                  current={current}
                  ariaLabel={thread.title}
                  track="frapp intelligence: open thread"
                  onClick={() => openThreadRow(thread.id)}
                >
                  <EmojiText text={thread.title} />
                </IndentedRow>
              );
            })}
          </ul>
        ) : null}
      </div>
    </HomePlace>
  );
}
