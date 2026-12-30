import type { ReactNode } from "react";
import { vi } from "vitest";
import { isBetweenChapters } from "@repo/validation";

/**
 * The part of `@repo/hooks` the chat screens read for conversations between
 * chapters, for a spec whose stand-in has no API: the real people around one
 * between chapters, whose read the spec answers, and nothing read around any
 * other channel. `chat` is the spec's own reads.
 */
export async function betweenChaptersHooks(chat: {
  useChannels: () => unknown;
  useChannelUnreadCounts?: () => unknown;
}) {
  const people = await vi.importActual<
    typeof import("@repo/hooks/conversation-people")
  >("@repo/hooks/conversation-people");
  const { isCouncilRow, isGroupRow, isOutsideRow } = await vi.importActual<
    typeof import("@repo/hooks/shared-conversations")
  >("@repo/hooks/shared-conversations");
  const { ConversationPeopleProvider: Around } = people;
  return {
    isCouncilRow,
    isGroupRow,
    isOutsideRow,
    useAllChannels: chat.useChannels,
    useAllUnread: chat.useChannelUnreadCounts,
    useConversationPeople: people.useConversationPeople,
    ConversationPeopleProvider: ({
      channel,
      children,
    }: {
      channel: { id: string; type?: string | null };
      children?: ReactNode;
    }) =>
      isBetweenChapters(channel) ? (
        <Around channel={channel}>{children}</Around>
      ) : (
        children
      ),
  };
}

type Answer = { data?: unknown; error?: unknown; status?: number };

/**
 * What is drawn in it reads the real hooks over an API that answers by path,
 * and nothing for a path it isn't given. "me" is signed in.
 */
export async function apiAround(
  answer: (
    path: string,
    init: { params?: { path?: unknown; query?: unknown }; body?: unknown },
  ) => Answer | Promise<Answer> | undefined,
) {
  const { FrappClientProvider } =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { QueryClient, QueryClientProvider } = await vi.importActual<
    typeof import("@tanstack/react-query")
  >("@tanstack/react-query");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const call = async (path: string, init = {}) => {
    const said =
      (await answer(path, init)) ??
      (path === "/v1/users/me" ? { data: { id: "me" } } : { data: [] });
    const { status = said.error ? 500 : 200 } = said;
    return {
      ...said,
      response: { ok: status < 400, status, headers: new Headers() },
    };
  };
  const client = { GET: call, POST: call } as unknown as Parameters<
    typeof FrappClientProvider
  >[0]["client"];
  return function ApiAround({ children }: { children: ReactNode }) {
    return (
      <FrappClientProvider client={client} chapterId="chapter-1" userId="me">
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </FrappClientProvider>
    );
  };
}

/** Answers who is in a conversation between chapters, for what is drawn in it. */
export const peopleAround = (get: () => Promise<Answer>) =>
  apiAround((path) =>
    path === "/v1/shared-conversations/{id}/people" ? get() : undefined,
  );
