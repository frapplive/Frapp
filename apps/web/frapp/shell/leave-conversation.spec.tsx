import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FrappClientProvider } from "@repo/hooks";
import {
  sharedGroupFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  dropGroupConversation,
  type SharedConversations,
} from "@repo/hooks/shared-conversations-cache";
import {
  CONVERSATION_MENU_WORDS,
  SHARED_CONVERSATIONS_KEY,
} from "@repo/validation";
import { useChannelRowMenus, type MenuChannel } from "./channel-menu";

const page = vi.hoisted(() => ({ replace: vi.fn(), toast: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useRouter: () => ({ push: vi.fn(), replace: page.replace }),
  usePathname: () => "/messages",
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  errorToast: page.toast,
}));

/** A conversation's header, as far as its menu goes. */
function Header({ channel }: { channel: MenuChannel }) {
  const { entriesFor, dialogs } = useChannelRowMenus({
    onOpen: () => undefined,
    categories: [],
    isUnread: () => false,
    conversations: { titleOf: () => "Mixer plan" },
  });
  const leave = entriesFor(channel).find(
    (entry) =>
      entry !== "separator" &&
      "label" in entry &&
      entry.label === CONVERSATION_MENU_WORDS.leave,
  );
  if (!leave || leave === "separator" || !("onSelect" in leave)) return null;
  return (
    <>
      <button type="button" onClick={() => leave.onSelect?.()}>
        ask
      </button>
      {dialogs}
    </>
  );
}

/** Messages, which draws the open conversation only while the list has it. */
function Page() {
  const { data } = useQuery<SharedConversations>({
    queryKey: SHARED_CONVERSATIONS_KEY,
    enabled: false,
  });
  const open = data?.groups.find(({ id }) => id === "g-1");
  return open ? (
    <Header channel={{ ...open, name: "", member_ids: [] } as MenuChannel} />
  ) : (
    <p>no row</p>
  );
}

/** Leaves the open group; `post` is what the API does with it. */
async function leave(post: () => Promise<unknown>) {
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false, enabled: false } },
  });
  queries.setQueryData(
    SHARED_CONVERSATIONS_KEY,
    sharedListFixture([], { groups: [sharedGroupFixture("g-1")] }),
  );
  const POST = vi.fn(post);
  render(
    <FrappClientProvider client={{ POST } as never} chapterId="chapter">
      <QueryClientProvider client={queries}>
        <Page />
      </QueryClientProvider>
    </FrappClientProvider>,
  );
  await userEvent.click(screen.getByRole("button", { name: "ask" }));
  await userEvent.click(
    screen.getByRole("button", { name: CONVERSATION_MENU_WORDS.leave }),
  );
  expect(POST).toHaveBeenCalledOnce();
  return queries;
}

/** The API's answer, for a test to give when it is ready to. */
function answer() {
  let give!: (value: unknown) => void;
  const given = new Promise((resolve) => (give = resolve));
  return {
    post: () => given,
    give: (value: unknown) => act(async () => give(value)),
  };
}

const LEFT = { data: { success: true } };

describe("leaving the open group from its header", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.history.replaceState(null, "", "/messages?channel=g-1");
  });
  afterEach(() => vi.restoreAllMocks());

  it("shows Messages, though the row and its menu went first", async () => {
    const { post, give } = answer();
    const queries = await leave(post);
    // A live signal can read the list again before the leave has answered.
    act(() => void dropGroupConversation(queries, "g-1"));
    expect(await screen.findByText("no row")).toBeInTheDocument();
    expect(page.replace).not.toHaveBeenCalled();
    await give(LEFT);
    expect(page.replace).toHaveBeenCalledExactlyOnceWith("/messages");
  });

  it("shows it at once, not after the lists are read again", async () => {
    vi.spyOn(QueryClient.prototype, "invalidateQueries").mockReturnValue(
      new Promise(() => undefined),
    );
    await leave(async () => LEFT);
    expect(await screen.findByText("no row")).toBeInTheDocument();
    expect(page.replace).toHaveBeenCalledExactlyOnceWith("/messages");
  });

  it("stays on what was opened since", async () => {
    const { post, give } = answer();
    await leave(post);
    window.history.replaceState(null, "", "/messages?channel=dm-sam");
    await give(LEFT);
    expect(page.replace).not.toHaveBeenCalled();
  });

  it("keeps a new message that was opened over it", async () => {
    const { post, give } = answer();
    await leave(post);
    window.history.replaceState(
      null,
      "",
      "/messages?channel=g-1&new=1&others=all",
    );
    await give(LEFT);
    expect(page.replace).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?new=1&others=all");
  });

  it("says it couldn't be left after its header has gone", async () => {
    const { post, give } = answer();
    const queries = await leave(post);
    act(() => void dropGroupConversation(queries, "g-1"));
    expect(await screen.findByText("no row")).toBeInTheDocument();
    await give({ error: { statusCode: 500 } });
    expect(page.toast).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ line: CONVERSATION_MENU_WORDS.leaveFailed }),
    );
    expect(page.replace).not.toHaveBeenCalled();
  });
});
