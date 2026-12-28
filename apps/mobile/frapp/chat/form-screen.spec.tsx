import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EMPTY_PLACES } from "@repo/validation";
import type { ChatMessage } from "@repo/chat-core/types";

/**
 * A form's two pushed screens on the phone (#7590 part 3b): the form to
 * answer, and its creator's Responses. The words are read from the shared
 * constants the screens draw them from; the reads and the save go through a
 * stand-in API client, as the real hooks call it.
 */
const data = vi.hoisted(() => ({
  now: 0,
  row: null as unknown,
  toast: vi.fn(),
  shareCsv: vi.fn(async () => true),
  own: null as unknown,
  responses: null as unknown,
  put: vi.fn(),
}));

vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return reactNativeStub;
});
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(data.toast),
}));
vi.mock("@/lib/chat/share-csv", () => ({ shareCsv: data.shareCsv }));
vi.mock("@/lib/chat/use-message-thread", () => ({
  useHeldChannelMessage: () => data.row,
}));
vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/hooks")>()),
  useChapterAccent: () => null,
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

import {
  onlineManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { FORM_RESPONSES_WORDS } from "@repo/chat-core/form-responses";
import { FORM_PAGE_WORDS } from "@repo/chat-core/forms";
import { FrappClientProvider } from "@repo/hooks";
import { ProgressBar } from "@repo/ui/phone/progress";
import { screenText } from "@/test/screen-text";
import { drawnSymbols } from "@/test/symbols";
import { viewWord } from "@/test/view-word";
import { rememberFormRow } from "./form-rows";
import { FormScreen } from "./form-screen";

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

let tree: ReactTestRenderer | null = null;

async function draw(view: "fill" | "responses") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  await act(async () => {
    tree = create(
      <QueryClientProvider client={queryClient}>
        <FrappClientProvider client={client as never} chapterId="chapter">
          <FormScreen channelId="brothers" messageId="m1" view={view} />
        </FrappClientProvider>
      </QueryClientProvider>,
    );
  });
  await settle();
}

/** Lets the reads and the save land. */
async function settle() {
  for (let turn = 0; turn < 5; turn += 1) {
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  }
}

const text = () => screenText(tree!);

function controls(role: string, label: string | RegExp) {
  return tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      node.props.accessibilityRole === role &&
      typeof node.props.accessibilityLabel === "string" &&
      (typeof label === "string"
        ? node.props.accessibilityLabel === label
        : label.test(node.props.accessibilityLabel)),
  );
}

function only(role: string, label: string | RegExp) {
  const [node] = controls(role, label);
  if (!node) throw new Error(`no ${role} ${String(label)}`);
  return node;
}

/** The text input a screen reader names with this question. */
function input(label: RegExp) {
  const [node] = tree!.root.findAll(
    (each) =>
      each.type === ("TextInput" as never) &&
      label.test(String(each.props.accessibilityLabel)),
  );
  if (!node) throw new Error(`no input ${String(label)}`);
  return node;
}

const press = async (node: { props: { onPress?: () => void } }) => {
  await act(async () => node.props.onPress?.());
  await settle();
};

beforeEach(() => {
  vi.clearAllMocks();
  data.now = NOW.getTime();
  data.row = formRow();
  data.own = null;
  data.responses = { responses: [], not_responded: [] };
});
afterEach(() => {
  act(() => tree?.unmount());
  tree = null;
});

describe("the form to answer", () => {
  it("says it is offline under the no-connection symbol", async () => {
    onlineManager.setOnline(false);
    await draw("fill");
    const [note] = tree!.root.findAll(
      (node) => node.props.testID === "form-note",
    );
    expect(drawnSymbols(note!).map(({ name }) => name)).toEqual(["cloudOff"]);
    onlineManager.setOnline(true);
  });

  it("reads its questions, and Send asks for the required ones first", async () => {
    await draw("fill");
    expect(text()).toContain("Formal RSVP");
    expect(text()).toMatch(/Form · Closes /);
    expect(text()).toContain("Tell us about your date");
    expect(text()).toContain("Name");
    expect(text()).toContain("Chicken");

    await press(only("button", FORM_PAGE_WORDS.send));
    expect(text()).toContain("One question needs an answer.");
    expect(data.put).not.toHaveBeenCalled();
  });

  it("sends the answers, says so and goes back", async () => {
    await draw("fill");
    await act(async () =>
      input(/^Question 1: Name/).props.onChangeText("Jordan"),
    );
    await press(only("radio", "Pasta"));
    await press(only("button", FORM_PAGE_WORDS.send));
    expect(data.put).toHaveBeenCalledWith({ q1: "Jordan", q2: "o2" });
    expect(data.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: FORM_PAGE_WORDS.sent }),
    );
    expect(vi.mocked(useRouter().back)).toHaveBeenCalled();
  });

  it("says in an error toast that they didn't send, and Try again sends them", async () => {
    client.PUT.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await draw("fill");
    await act(async () =>
      input(/^Question 1: Name/).props.onChangeText("Jordan"),
    );
    await press(only("button", FORM_PAGE_WORDS.send));
    expect(data.toast).toHaveBeenCalledWith(
      expect.objectContaining({ tone: "error", retry: expect.any(Function) }),
    );
    expect(vi.mocked(useRouter().back)).not.toHaveBeenCalled();
    await act(async () => data.toast.mock.calls[0]![0].retry());
    await settle();
    expect(data.put).toHaveBeenCalledWith({ q1: "Jordan" });
  });

  it("updates answers sent before", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    await draw("fill");
    expect(input(/^Question 1: Name/).props.value).toBe("Jordan");
    await press(only("button", FORM_PAGE_WORDS.update));
    expect(data.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: FORM_PAGE_WORDS.updated }),
    );
  });

  it("shows a closed form's answers read-only, with nothing to send", async () => {
    data.row = formRow({
      payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" },
    });
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    await draw("fill");
    expect(text()).toContain("These are the answers you sent.");
    expect(input(/^Question 1: Name/).props.editable).toBe(false);
    expect(controls("button", FORM_PAGE_WORDS.update)).toEqual([]);
  });

  it("goes back once the form is deleted", async () => {
    vi.mocked(useRouter().canGoBack).mockReturnValue(true);
    await draw("fill");
    data.row = formRow({ is_deleted: true });
    await act(async () => {
      tree!.update(
        <QueryClientProvider client={new QueryClient()}>
          <FrappClientProvider client={client as never} chapterId="chapter">
            <FormScreen channelId="brothers" messageId="m1" view="fill" />
          </FrappClientProvider>
        </QueryClientProvider>,
      );
    });
    expect(vi.mocked(useRouter().back)).toHaveBeenCalled();
    expect(text()).toContain(FORM_PAGE_WORDS.gone);
    vi.mocked(useRouter().canGoBack).mockReturnValue(false);
  });
});

describe("unsent answers (#7590)", () => {
  it("keeps them through the swipe back, and shows them on the next open", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    await draw("fill");
    await act(async () =>
      input(/^Question 1: Name/).props.onChangeText("Riley"),
    );
    // The swipe back unmounts the screen without asking.
    act(() => tree?.unmount());
    await draw("fill");
    expect(input(/^Question 1: Name/).props.value).toBe("Riley");
    expect(data.put).not.toHaveBeenCalled();
  });

  it("drops them once they are sent", async () => {
    await draw("fill");
    await act(async () =>
      input(/^Question 1: Name/).props.onChangeText("Jordan"),
    );
    await press(only("button", FORM_PAGE_WORDS.send));
    expect(data.put).toHaveBeenCalled();
    act(() => tree?.unmount());
    await draw("fill");
    expect(input(/^Question 1: Name/).props.value ?? "").toBe("");
  });

  it("stays closed once seen closed, after its row leaves the window", async () => {
    data.own = { answers: { q1: "Jordan" }, updated_at: NOW.toISOString() };
    // The card was pressed while the form was open.
    rememberFormRow(formRow());
    data.row = formRow({
      payload: { ...FORM, closed_at: "2026-11-30T00:00:00Z" },
    });
    await draw("fill");
    expect(text()).toContain("These are the answers you sent.");
    data.row = undefined;
    await act(async () => {
      tree!.update(
        <QueryClientProvider client={new QueryClient()}>
          <FrappClientProvider client={client as never} chapterId="chapter">
            <FormScreen channelId="brothers" messageId="m1" view="fill" />
          </FrappClientProvider>
        </QueryClientProvider>,
      );
    });
    await settle();
    expect(text()).toContain("These are the answers you sent.");
    expect(controls("button", FORM_PAGE_WORDS.update)).toEqual([]);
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
    await draw("responses");
    expect(text()).toContain("Responses · 1 response");
    expect(text()).toContain("1. Name");
    expect(text()).toContain("Jordan");
    expect(text()).toContain("1 · 100%");
    expect(
      tree!.root.findAllByType(ProgressBar).map(({ props }) => props.share),
    ).toEqual([1, 0]);
    expect(text()).toContain("Not answered yet (1)");
    // An unnamed member reads as everywhere else, never as one who left.
    expect(text()).toContain("Member 3f9a1c");
  });

  it("shows each person's answers, and exports them", async () => {
    await draw("responses");
    await viewWord(() => tree!).pick("Individual");
    expect(text()).toContain("Sam Rivera");
    expect(text()).toContain("Chicken");
    await press(only("button", FORM_RESPONSES_WORDS.export));
    expect(data.shareCsv).toHaveBeenCalledTimes(1);
  });

  it("says no one has answered, with nothing to export", async () => {
    data.responses = { responses: [], not_responded: [] };
    await draw("responses");
    expect(text()).toContain(EMPTY_PLACES.responses.line);
    expect(controls("button", FORM_RESPONSES_WORDS.export)).toEqual([]);
  });
});
