import type { ComponentProps } from "react";
import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  blockActionLabel,
  BLOCK_CONFIRM_LABEL,
  UNBLOCK_LABEL,
  unblockActionLabel,
} from "@repo/chat-core/block-copy";
import { readNewMessageDraft } from "@repo/chat-core/first-message";
import { createFrappClient } from "@repo/api-sdk";
import { DIRECTORY_WORDS, FrappClientProvider, useChannels } from "@repo/hooks";
import type { OutsidePersonCard } from "@repo/hooks/other-chapters";
import {
  directFixture,
  outsidePersonFixture,
  receivedRequestFixture,
  sentRequestFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  BETWEEN_WORDS,
  ERROR_CARD_WORDS,
  SHARED_NOT_FOUND_REFUSAL,
} from "@repo/validation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { inShell, shown, spotOf } from "@/tests/in-shell";
import { OutsideCard } from "./outside-card";

/** What is asked of the API is mocked at the wire, so the rules are the real ones. */
const page = vi.hoisted(() => ({
  onClose: vi.fn(),
  answer: (() => null) as () => Response | null,
  /** What the member has between chapters. */
  list: {} as object,
  asked: [] as string[],
}));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "me" }));

const KAI = outsidePersonFixture();
const answers = (over: Partial<OutsidePersonCard> = {}) => {
  page.answer = () =>
    Response.json({
      ...KAI,
      class_year: 2027,
      bio: "Ask me about fall rush.",
      channel_id: null,
      blocked: false,
      ...over,
    });
};

/** The shell reads the channels, and the conversations between chapters follow. */
const Shell = () => {
  useChannels();
  return null;
};

function draw(
  request?: ComponentProps<typeof OutsideCard>["request"],
  known?: ComponentProps<typeof OutsideCard>["known"],
) {
  const client = createFrappClient({
    baseUrl: "https://api.test",
    getAuthToken: () => "token",
    getChapterId: () => "chapter",
  });
  const queries = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return inShell({
    at: "/events",
    wrapper: ({ children }) => (
      <QueryClientProvider client={queries}>
        <FrappClientProvider client={client} chapterId="chapter">
          <Shell />
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
    draw: ({ address }) =>
      address === "/events" ? (
        <OutsideCard
          of={{ userId: "kai", chapterId: "delta" }}
          onClose={page.onClose}
          request={request}
          known={known}
        />
      ) : (
        <p>At {address}</p>
      ),
  });
}
const theirs = () => screen.findByRole("heading", { name: "Kai Reyes" });
const open = () => {
  draw();
  return theirs();
};
const message = () =>
  screen.queryByRole("button", { name: DIRECTORY_WORDS.message });
const more = () =>
  screen.queryByRole("button", {
    name: DIRECTORY_WORDS.memberActions("Kai Reyes"),
  });

beforeEach(() => {
  page.onClose.mockReset();
  page.asked = [];
  page.list = {};
  answers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const { pathname } = new URL(request.url);
      page.asked.push(`${request.method} ${pathname}`);
      return pathname.includes("/other-chapters/")
        ? (page.answer() ?? new Promise<Response>(() => undefined))
        : pathname === "/v1/shared-conversations"
          ? Response.json({ councils: [], direct: [], ...page.list })
          : Response.json(pathname === "/v1/channels" ? [] : {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the card of someone at another chapter", () => {
  it("says who they are and what they do where, and nothing of how else to reach them", async () => {
    await open();
    expect(screen.getByText("Class of 2027")).toBeInTheDocument();
    expect(screen.getByText("Ask me about fall rush.")).toBeInTheDocument();
    expect(screen.getByText("Delta Nu Rho")).toBeInTheDocument();
    expect(screen.getByText("President")).toBeInTheDocument();
    // Their letters are on the plate alone.
    expect(screen.getAllByText("ΔΝΡ")).toHaveLength(1);
    // Nothing to report or block before there is a conversation.
    expect(more()).toBeNull();
    // Read for the chapter they were met at.
    expect(page.asked).toContain("GET /v1/other-chapters/delta/people/kai");
  });

  describe("opened from a list of officers", () => {
    const listed = {
      name: "Kai Reyes",
      title: "Rush Chair",
      chapter: {
        id: "delta",
        name: "Delta Nu Rho",
        mark_text: "ΔΝΡ",
        color: "#1e3a8a",
      },
      email: "kai@example.com",
      shared: true,
    };
    const refused = () => {
      page.answer = () => Response.json({ statusCode: 404 }, { status: 404 });
    };

    it("says what the list does where the two can't chat, and no Message", async () => {
      refused();
      draw(undefined, listed);
      await theirs();
      expect(screen.getByText("Delta Nu Rho")).toBeInTheDocument();
      expect(screen.getByText("Rush Chair")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /kai@example/ })).toHaveAttribute(
        "href",
        "mailto:kai@example.com",
      );
      expect(
        screen.getByRole("button", { name: "Copy email" }),
      ).toBeInTheDocument();
      expect(message()).toBeNull();
      expect(more()).toBeNull();
      expect(screen.queryByText(SHARED_NOT_FOUND_REFUSAL)).toBeNull();
    });

    it("says why there is no address where they keep it back", async () => {
      refused();
      draw(undefined, { ...listed, email: "Email not shared", shared: false });
      await theirs();
      expect(screen.getByText("Email not shared")).toBeInTheDocument();
      expect(screen.queryByRole("link")).toBeNull();
      expect(screen.queryByRole("button", { name: "Copy email" })).toBeNull();
    });

    it("is their own card, with Message, where they can", async () => {
      draw(undefined, listed);
      await theirs();
      expect(screen.getByText("President")).toBeInTheDocument();
      expect(message()).not.toBeNull();
      expect(screen.queryByText("kai@example.com")).toBeNull();
    });
  });

  it("puts them in New message where there is no conversation yet", async () => {
    await open();
    await userEvent.click(message()!);
    expect(page.onClose).toHaveBeenCalledOnce();
    expect(shown().address).toBe("/messages?new=1");
    expect(readNewMessageDraft("me", "chapter").to[0]).toMatchObject({
      user_id: "kai",
      chapter: { id: "delta" },
    });
  });

  it("opens the conversation there is, and reports or blocks it", async () => {
    page.list = { direct: [directFixture("d-kai")] };
    answers({ channel_id: "d-kai" });
    await open();
    await userEvent.click(message()!);
    // At the side of the page the card was opened on.
    expect(spotOf(screen.getByText("At /messages?channel=d-kai"))).toBe("side");
    expect(shown().over?.address).toBe("/events");

    await userEvent.click(more()!);
    await userEvent.click(
      screen.getByRole("menuitem", { name: BETWEEN_WORDS.report }),
    );
    expect(
      screen.getByRole("dialog", { name: BETWEEN_WORDS.reportConversation }),
    ).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(more()!);
    await userEvent.click(
      screen.getByRole("menuitem", { name: blockActionLabel("Kai Reyes") }),
    );
    expect(
      screen.getByRole("button", { name: BLOCK_CONFIRM_LABEL }),
    ).toBeInTheDocument();
  });

  it("opens the request they sent", async () => {
    page.list = {
      requests: { received: [receivedRequestFixture("q-1")], sent: [] },
    };
    await open();
    await vi.waitFor(() => expect(more()).not.toBeNull());
    await userEvent.click(message()!);
    expect(shown().address).toBe("/messages?request=q-1");
  });

  it("reports and blocks over a request they sent", async () => {
    page.list = {
      requests: { received: [receivedRequestFixture("q-1")], sent: [] },
    };
    await open();
    await vi.waitFor(() => expect(more()).not.toBeNull());
    await userEvent.click(more()!);
    expect(
      screen.getByRole("menuitem", { name: blockActionLabel("Kai Reyes") }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("menuitem", { name: BETWEEN_WORDS.report }),
    );
    expect(
      screen.getByRole("dialog", { name: BETWEEN_WORDS.reportRequest }),
    ).toBeInTheDocument();
  });

  it("over their request open behind it, offers no message, and a block answers it", async () => {
    page.list = {
      requests: { received: [receivedRequestFixture("q-1")], sent: [] },
    };
    const onAnswered = vi.fn();
    draw({ id: "q-1", onAnswered });
    await theirs();
    await waitFor(() => expect(more()).not.toBeNull());
    expect(message()).toBeNull();
    await userEvent.click(more()!);
    await userEvent.click(
      screen.getByRole("menuitem", { name: blockActionLabel("Kai Reyes") }),
    );
    expect(onAnswered).not.toHaveBeenCalled();
    await userEvent.click(
      screen.getByRole("button", { name: BLOCK_CONFIRM_LABEL }),
    );
    await waitFor(() => expect(onAnswered).toHaveBeenCalledOnce());
  });

  it("offers no message to someone already asked, whom one request is all there is to send", async () => {
    answers({ reach: "sent" });
    await open();
    expect(message()).toBeNull();
    cleanup();

    page.list = {
      requests: { received: [], sent: [sentRequestFixture("q-2")] },
    };
    await open();
    await vi.waitFor(() => expect(message()).not.toBeNull());
    await userEvent.click(message()!);
    expect(shown().address).toBe("/messages?request=q-2");
  });

  it("offers someone blocked no message, and to unblock them", async () => {
    answers({ blocked: true });
    await open();
    expect(message()).toBeNull();
    await userEvent.click(more()!);
    expect(screen.getAllByRole("menuitem")).toHaveLength(1);
    await userEvent.click(
      screen.getByRole("menuitem", { name: unblockActionLabel("Kai Reyes") }),
    );
    expect(
      screen.getByRole("button", { name: UNBLOCK_LABEL }),
    ).toBeInTheDocument();
  });

  it("holds its place while it is read", () => {
    page.answer = () => null;
    draw();
    expect(
      screen.getByRole("status", { name: BETWEEN_WORDS.personLoading }),
    ).toBeInTheDocument();
  });

  it("says so when they can't be found, and offers another try when it didn't load", async () => {
    page.answer = () => Response.json({ statusCode: 404 }, { status: 404 });
    draw();
    expect(
      await screen.findByText(SHARED_NOT_FOUND_REFUSAL),
    ).toBeInTheDocument();
    cleanup();

    page.answer = () => Response.json({ statusCode: 500 }, { status: 500 });
    draw();
    expect(
      await screen.findByText(BETWEEN_WORDS.personFailed),
    ).toBeInTheDocument();
    answers();
    await userEvent.click(
      screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
    );
    expect(await theirs()).toBeInTheDocument();
  });
});
