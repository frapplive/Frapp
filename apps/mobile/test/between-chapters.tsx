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
  const { isSharedRow } = await vi.importActual<
    typeof import("@repo/hooks/shared-conversations")
  >("@repo/hooks/shared-conversations");
  const { ConversationPeopleProvider: Around } = people;
  return {
    isSharedRow,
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
    useBlockSharedPerson: () => ({ isPending: false, mutate: vi.fn() }),
  };
}

/** Answers who is in a conversation between chapters, for what is drawn in it. */
export async function peopleAround(
  get: () => Promise<{ data?: unknown; error?: unknown }>,
) {
  const { FrappClientProvider } =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  const { QueryClient, QueryClientProvider } = await vi.importActual<
    typeof import("@tanstack/react-query")
  >("@tanstack/react-query");
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const client = {
    GET: async (path: string) =>
      path === "/v1/shared-conversations/{id}/people" ? get() : { data: [] },
  } as unknown as Parameters<typeof FrappClientProvider>[0]["client"];
  return function PeopleAround({ children }: { children: ReactNode }) {
    return (
      <FrappClientProvider client={client} chapterId="chapter-1" userId="me">
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </FrappClientProvider>
    );
  };
}
