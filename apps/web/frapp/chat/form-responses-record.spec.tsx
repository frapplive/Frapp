import { cleanup, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FORM_RESPONSES_WORDS } from "@repo/chat-core/form-responses";
import { FORM_PAGE_WORDS } from "@repo/chat-core/forms";
import type { ChatMessage } from "@repo/chat-core/types";
import { FrappClientProvider } from "@repo/hooks";
import { EMPTY_PLACES } from "@repo/validation";
import { inShell, spotOf } from "@/tests/in-shell";
import { FormResponsesRecord } from "./form-responses-record";
import { rememberFormRow } from "./form-rows";

/** Everyone's answers as an address of their own; what is in them is `form-pages.spec.tsx`'s. */
vi.mock("../shell/reads-notices", () => ({ ReadsNotices: () => null }));
vi.mock("@/lib/realtime/supabase-realtime", () => ({
  getRealtimeClient: () => null,
}));

const row = (id: string, over: object = {}) => ({
  id,
  channel_id: "c1",
  sender_id: "me",
  kind: "form",
  content: "Formal RSVP",
  payload: {
    title: "Formal RSVP",
    questions: [{ id: "q1", type: "short_answer", title: "Name" }],
  },
  created_at: "2026-11-29T16:02:00Z",
  is_deleted: false,
  ...over,
});

const asked: string[] = [];
function draw(address: string, thread: () => object = () => ({})) {
  asked.length = 0;
  const client = {
    GET: vi.fn(async (path: string) => {
      asked.push(path);
      if (path.endsWith("/form-responses")) {
        return { data: { responses: [], not_responded: [] } };
      }
      return thread();
    }),
  };
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  inShell({
    at: address,
    draw: ({ address: at }) =>
      at.includes("responses=") ? <FormResponsesRecord /> : <p>conversation</p>,
    wrapper: ({ children }) => (
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client as never} chapterId="chapter">
          {children}
        </FrappClientProvider>
      </QueryClientProvider>
    ),
  });
}

afterEach(cleanup);

describe("a form's responses at their address", () => {
  it("are the card's that was pressed, at once", async () => {
    rememberFormRow(row("handed") as unknown as ChatMessage);
    draw("/chat?channel=c1&responses=handed");
    const title = await screen.findByText("Formal RSVP");
    expect(spotOf(title)).toBe("middle");
    expect(await screen.findByText(EMPTY_PLACES.responses.line)).toBeVisible();
    // The card had the form already, so its thread is not read for it.
    expect(asked.filter((path) => path.includes("thread"))).toEqual([]);
    expect(
      screen.getByRole("button", { name: /^Back to/ }),
    ).toBeInTheDocument();
  });

  it("read the form first from a link", async () => {
    draw("/chat?channel=c1&responses=linked", () => ({
      data: { root: row("linked"), replies: [], follow_state: null },
    }));
    expect(await screen.findByText("Formal RSVP")).toBeVisible();
  });

  it("say so when the form is gone, or didn't load", async () => {
    draw("/chat?channel=c1&responses=deleted", () => ({
      data: {
        root: row("deleted", { is_deleted: true }),
        replies: [],
        follow_state: null,
      },
    }));
    expect(await screen.findByText(FORM_PAGE_WORDS.gone)).toBeVisible();
    cleanup();
    draw("/chat?channel=c1&responses=lost", () => ({
      error: { message: "down" },
      response: { status: 500 },
    }));
    expect(
      await screen.findByText(FORM_RESPONSES_WORDS.loadFailed),
    ).toBeVisible();
  });
});
