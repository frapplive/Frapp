import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * A form a card opened, beside its conversation (#7590 part 3b): the form to
 * answer, and its creator's Responses. The words are read from the shared
 * constants the pane draws them from; the reads and the save go through a
 * stand-in API client, as the real hooks call it.
 */
const data = vi.hoisted(() => ({
  now: 0,
  own: null as unknown,
  responses: null as unknown,
  put: vi.fn(),
  toast: vi.fn(),
  exportRows: vi.fn(),
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useNow: () => data.now,
}));
// `@repo/hooks/form-page` takes these from their own modules.
vi.mock("@repo/hooks/use-now", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-now")>()),
  useNow: () => data.now,
}));
vi.mock("@repo/hooks/use-members", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks/use-members")>()),
  useMemberDisplayNames: () => ({
    nameFor: (id: string) => (id === "member-2" ? "Sam Rivera" : null),
  }),
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(data.toast),
}));
vi.mock("../settings/reports-export", () => ({
  exportReportRows: data.exportRows,
}));

import { FORM_RESPONSES_WORDS } from "@repo/chat-core/form-responses";
import { FORM_PAGE_WORDS, readFormPayload } from "@repo/chat-core/forms";
import { FrappClientProvider } from "@repo/hooks";
import { UNSAVED_CHANGES_WORDS, EMPTY_PLACES } from "@repo/validation";
import { FormPagePane, FormResponsesPane } from "./form-pages";
import { InSidePane } from "@/tests/in-side-pane";

const NOW = new Date(2026, 11, 1, 12, 0);

const FORM = {
  title: "Formal RSVP",
  description: "Tell us about your date",
  questions: [
    { id: "q1", type: "short_answer", title: "Name", required: true },
    {
      id: "q2",
      type: "multiple_choice",
      title: "Meal",
      options: [
        { id: "o1", label: "Chicken" },
        { id: "o2", label: "Pasta" },
      ],
    },
  ],
  closes_at: new Date(2026, 11, 3, 21, 0).toISOString(),
};

function formRow(overrides: Record<string, unknown> = {}): ChatMessage {
  return {
    id: "m1",
    channel_id: "brothers",
    sender_id: "viewer-1",
    content: "Formal RSVP",
    kind: "form",
    payload: FORM,
    reply_to_id: null,
    edited_at: null,
    is_deleted: false,
    created_at: "2026-11-29T16:02:00Z",
    client_message_id: "client-m1",
    mentions: [],
    reactions: {},
    actions: [],
    _status: "confirmed",
    ...overrides,
  } as unknown as ChatMessage;
}

const client = {
  GET: vi.fn(async (path: string) =>
    path.endsWith("/form-responses")
      ? { data: data.responses, error: undefined }
      : { data: { response: data.own }, error: undefined },
  ),
  PUT: vi.fn(async (_path: string, init: { body: { answers: unknown } }) => {
    data.put(init.body.answers);
    return {
      data: { answers: init.body.answers, updated_at: NOW.toISOString() },
      error: undefined,
    };
  }),
};

const inClient = (pane: ReactNode, queryClient: QueryClient) => (
  <QueryClientProvider client={queryClient}>
    <FrappClientProvider client={client as never} chapterId="chapter">
      {pane}
    </FrappClientProvider>
  </QueryClientProvider>
);

const newQueries = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** The form to answer, as a card's Fill opens it. */
function draw(row: ChatMessage = formRow()) {
  const onClose = vi.fn();
  const Live = ({ live }: { live: ChatMessage | undefined }) => (
    <InSidePane onClose={onClose}>
      <FormPagePane live={live} pressed={row} onDone={onClose} />
    </InSidePane>
  );
  const queries = newQueries();
  const view = render(inClient(<Live live={row} />, queries));
  return {
    onClose,
    rerender: (next: ChatMessage | undefined) =>
      view.rerender(inClient(<Live live={next} />, queries)),
    unmount: view.unmount,
  };
}

const drawResponses = () =>
  render(
    inClient(
      <FormResponsesPane
        messageId="m1"
        payload={readFormPayload(formRow())!}
      />,
      newQueries(),
    ),
  );

beforeEach(() => {
  vi.clearAllMocks();
  data.now = NOW.getTime();
  data.own = null;
  data.responses = { responses: [], not_responded: [] };
  data.exportRows.mockResolvedValue(undefined);
});
afterEach(cleanup);

/**
 * Waits for the questions, which hold until the answers are read. jsdom
 * trims the spaces at the edges of the label's hidden words.
 */
const nameField = () =>
  screen.findByRole("textbox", { name: /^Question 1:\s*Name/ });

describe("the form to answer", () => {
  it("says it is offline under the no-connection symbol", async () => {
    onlineManager.setOnline(false);
    draw();
    const note = await screen.findByRole("status");
    expect(note.querySelector("[data-symbol=cloudOff]")).not.toBeNull();
    expect(note.querySelector("[data-symbol=problem]")).toBeNull();
    onlineManager.setOnline(true);
  });

  it("reads its questions, and Send asks for the required ones first", async () => {
    draw();
    expect(screen.getByText("Formal RSVP")).toBeTruthy();
    expect(screen.getByText(/^Form · Closes /)).toBeTruthy();
    expect(screen.getByText("Tell us about your date")).toBeTruthy();
    await nameField();
    expect(screen.getByRole("radio", { name: "Chicken" })).toBeTruthy();

    const [send] = screen.getAllByRole("button", {
      name: FORM_PAGE_WORDS.send,
    });
    await userEvent.click(send!);
    expect(screen.getByRole("alert").textContent).toBe(
      "One question needs an answer.",
    );
    expect(data.put).not.toHaveBeenCalled();
  });

  it("sends the answers, says so and closes", async () => {
    const { onClose } = draw();
    await userEvent.type(await nameField(), "Jordan");
    await userEvent.click(screen.getByRole("radio", { name: "Pasta" }));
    const [send] = screen.getAllByRole("button", {
      name: FORM_PAGE_WORDS.send,
    });
    await userEvent.click(send!);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(data.put).toHaveBeenCalledWith({ q1: "Jordan", q2: "o2" });
    expect(data.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: FORM_PAGE_WORDS.sent }),
    );
  });

  it("says in an error toast that they didn't send, and Try again sends them", async () => {
    client.PUT.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { onClose } = draw();
    await userEvent.type(await nameField(), "Jordan");
    const [send] = screen.getAllByRole("button", {
      name: FORM_PAGE_WORDS.send,
    });
    await userEvent.click(send!);
    await waitFor(() =>
      expect(data.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          retry: expect.any(Function),
        }),
      ),
    );
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => data.toast.mock.calls[0]![0].retry());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(data.put).toHaveBeenCalledWith({ q1: "Jordan" });
  });

  it("updates answers sent before", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    draw();
    expect(((await nameField()) as HTMLInputElement).value).toBe("Jordan");
    const [update] = screen.getAllByRole("button", {
      name: FORM_PAGE_WORDS.update,
    });
    await userEvent.click(update!);
    await waitFor(() =>
      expect(data.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: FORM_PAGE_WORDS.updated,
        }),
      ),
    );
  });

  it("shows a closed form's answers read-only, with nothing to send", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    draw(formRow({ payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" } }));
    const field = (await nameField()) as HTMLInputElement;
    await waitFor(() =>
      expect(screen.getByText(/These are the answers you sent/)).toBeTruthy(),
    );
    expect(field.readOnly).toBe(true);
    expect(
      screen.queryByRole("button", { name: FORM_PAGE_WORDS.update }),
    ).toBeNull();
  });

  it("closes once the form is deleted", async () => {
    const { onClose, rerender } = draw();
    await nameField();
    act(() => rerender(formRow({ is_deleted: true })));
    expect(onClose).toHaveBeenCalled();
  });
});

describe("the open form's row (#7590)", () => {
  it("stays closed once seen closed, after its row leaves the loaded window", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    const { rerender } = draw();
    await nameField();
    expect(
      screen.getAllByRole("button", { name: FORM_PAGE_WORDS.update }).length,
    ).toBeGreaterThan(0);
    act(() =>
      rerender(
        formRow({ payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" } }),
      ),
    );
    await waitFor(() =>
      expect(screen.getByText(/These are the answers you sent/)).toBeTruthy(),
    );
    // Trimmed from the window: the open copy the card was pressed with
    // doesn't come back.
    act(() => rerender(undefined));
    expect(screen.getByText(/These are the answers you sent/)).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: FORM_PAGE_WORDS.update }),
    ).toBeNull();
  });
});

describe("unsent answers (#7590)", () => {
  it("keeps them when something else takes the pane, and shows them on the next open", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    const first = draw();
    const field = await nameField();
    await userEvent.clear(field);
    await userEvent.type(field, "Riley");
    first.unmount();

    draw();
    await waitFor(async () =>
      expect(((await nameField()) as HTMLInputElement).value).toBe("Riley"),
    );
    expect(data.put).not.toHaveBeenCalled();
  });

  it("drops them once they are sent", async () => {
    const first = draw();
    await userEvent.type(await nameField(), "Jordan");
    const [send] = screen.getAllByRole("button", {
      name: FORM_PAGE_WORDS.send,
    });
    await userEvent.click(send!);
    await waitFor(() => expect(first.onClose).toHaveBeenCalled());
    first.unmount();

    data.own = null;
    draw();
    expect(((await nameField()) as HTMLInputElement).value).toBe("");
  });

  it("drops them when the X's Discard is chosen", async () => {
    const first = draw();
    await userEvent.type(await nameField(), "Jordan");
    await userEvent.click(screen.getByRole("button", { name: /^Close/ }));
    await userEvent.click(
      await screen.findByRole("button", {
        name: UNSAVED_CHANGES_WORDS.discard,
      }),
    );
    expect(first.onClose).toHaveBeenCalled();
    first.unmount();

    draw();
    expect(((await nameField()) as HTMLInputElement).value).toBe("");
  });
});

describe("a form's responses", () => {
  beforeEach(() => {
    data.responses = {
      responses: [
        {
          user_id: "member-2",
          answers: { q1: "Jordan", q2: "o1" },
          created_at: NOW.toISOString(),
          updated_at: NOW.toISOString(),
        },
      ],
      not_responded: ["3f9a1c2e-0000"],
    };
  });

  it("sums each question and names who hasn't answered", async () => {
    drawResponses();
    await screen.findByText("1. Name");
    expect(screen.getByText(/^Responses · 1 response · Closes /)).toBeTruthy();
    expect(screen.getByText("Jordan")).toBeTruthy();
    expect(screen.getByText("1 · 100%")).toBeTruthy();
    expect(screen.getByText("Not answered yet (1)")).toBeTruthy();
    // An unnamed member reads as everywhere else, never as one who left.
    expect(screen.getByText("Member 3f9a1c")).toBeTruthy();
  });

  it("shows each person's answers, and exports them", async () => {
    drawResponses();
    await userEvent.click(
      await screen.findByRole("tab", { name: "Individual" }),
    );
    expect(screen.getByText("Sam Rivera")).toBeTruthy();
    await userEvent.click(
      screen.getByRole("button", { name: FORM_RESPONSES_WORDS.export }),
    );
    await userEvent.click(await screen.findByRole("menuitem", { name: "CSV" }));
    expect(data.exportRows).toHaveBeenCalledTimes(1);
    expect(data.exportRows.mock.calls[0]![2]).toBe("csv");
  });

  it("says no one has answered, with nothing to export", async () => {
    data.responses = { responses: [], not_responded: [] };
    drawResponses();
    await screen.findByText(EMPTY_PLACES.responses.line);
    expect(
      screen.queryByRole("button", { name: FORM_RESPONSES_WORDS.export }),
    ).toBeNull();
  });
});
