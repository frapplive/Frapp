import { useState } from "react";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepNewMessageDraft,
  readNewMessageDraft,
} from "@repo/chat-core/first-message";
import { createFrappClient } from "@repo/api-sdk";
import {
  dmSearchNoMatches,
  FrappClientProvider,
  useChannels,
} from "@repo/hooks";
import type { OtherChapter, OtherChapters } from "@repo/hooks/other-chapters";
import {
  outsidePersonFixture,
  receivedRequestFixture,
  sentRequestFixture,
  sharedListFixture,
} from "@repo/hooks/shared-conversation-fixtures";
import {
  backLabel,
  BETWEEN_WORDS as WORDS,
  ERROR_CARD_WORDS,
  OTHER_CHAPTERS_ALL,
  SHARED_UNCHECKED_REFUSAL,
} from "@repo/validation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PaneFrameContext, type PaneFrame } from "../ui/pane-frame";
import { OtherChaptersPane } from "./other-chapters";

/** The panes over a real client whose answers a test sets: the rules are theirs. */
const api = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));
vi.mock("@/lib/chat/viewer-id", () => ({ useChatViewerId: () => "me" }));
vi.mock(
  "../../../../packages/hooks/src/use-debounced-value",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useDebouncedValue: <T,>(value: T) => value,
  }),
);

const toasts = vi.hoisted(() => ({ toast: vi.fn() }));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toasts.toast),
}));

const KAI = outsidePersonFixture();
const DEE = outsidePersonFixture({
  user_id: "dee",
  name: "Dee Alvarez",
  title: null,
});
const ANA = outsidePersonFixture({
  user_id: "ana",
  name: "Ana Flores",
  title: null,
  reach: "request",
});
const chapterOf = (id: string, name: string, mark_text: string) => ({
  id,
  name,
  mark_text,
  color: "#6C2D7E",
  kind: "chapter" as const,
  school: { name: "Westfield University" },
});
const LIST: OtherChapters = {
  state: "open",
  chapters: [
    chapterOf("delta", "Delta Nu Rho", "ΔΝΡ"),
    chapterOf("theta", "Alpha Theta Rho", "ΑΘΡ"),
  ],
};
const DELTA: OtherChapter = {
  chapter: KAI.chapter,
  school: { name: "Westfield University" },
  exec: [KAI],
  officers: [DEE],
  members: [ANA],
};
const PATHS = {
  list: "/v1/other-chapters",
  people: "/v1/other-chapters/people",
  delta: "/v1/other-chapters/delta",
};

const on = { picked: vi.fn(), request: vi.fn(), back: vi.fn() };

const nothing = () => undefined;
/** New message, open in the middle: what was opened last. */
const MIDDLE: PaneFrame = {
  spot: "middle",
  aside: false,
  taken: false,
  room: true,
  back: null,
  onClose: null,
  resize: null,
  top: true,
  cameBack: () => false,
  onNamed: nothing,
  onCovered: () => nothing,
  onOwnPane: nothing,
  onClearSide: nothing,
};

/**
 * The panes with the address they are drawn for, in a shell that reads the
 * channels: the list between chapters follows them.
 */
function Panes({ start }: { start: string }) {
  useChannels();
  const [at, setAt] = useState(start);
  return (
    <OtherChaptersPane
      at={at}
      onChapter={setAt}
      onList={() => setAt(OTHER_CHAPTERS_ALL)}
      onPicked={on.picked}
      onOpenRequest={on.request}
      onBack={on.back}
    />
  );
}

function open(start: string = OTHER_CHAPTERS_ALL) {
  const client = createFrappClient({
    baseUrl: "https://api.test",
    getAuthToken: () => "token",
    getChapterId: () => "chapter",
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <FrappClientProvider client={client} chapterId="chapter">
        <PaneFrameContext value={MIDDLE}>
          <Panes start={start} />
        </PaneFrameContext>
      </FrappClientProvider>
    </QueryClientProvider>,
  );
}
const chapter = (name: string) => screen.findByRole("button", { name });
const search = () => screen.findByRole("searchbox", { name: WORDS.search });
/** Who is in New message, by their ids. */
const inTo = () =>
  readNewMessageDraft("me", "chapter").to.map((person) =>
    typeof person === "string" ? person : person.user_id,
  );

beforeEach(() => {
  on.picked.mockReset();
  on.request.mockReset();
  toasts.toast.mockReset();
  on.back.mockReset();
  api.answers = {
    [PATHS.list]: LIST,
    [PATHS.people]: { people: [] },
    [PATHS.delta]: DELTA,
    "/v1/shared-conversations": sharedListFixture([], { finder: "open" }),
    "/v1/chapters/current": { id: "chapter", kind: "chapter" },
    "/v1/channels": [],
  };
  keepNewMessageDraft("me", "chapter", { to: [], text: "hello there" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const request =
        input instanceof Request ? input : new Request(input, init);
      const answer = api.answers[new URL(request.url).pathname];
      if (answer === "never") return new Promise<Response>(() => undefined);
      return typeof answer === "number"
        ? Response.json({ statusCode: answer }, { status: answer })
        : Response.json(answer ?? {});
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the other chapters", () => {
  it("lists them by name with their letters, and goes back to the new message", async () => {
    open();
    expect(await chapter("Alpha Theta Rho")).toBeInTheDocument();
    expect(screen.getByText("ΑΘΡ")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: WORDS.otherChapters }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: backLabel("New message") }),
    );
    expect(on.back).toHaveBeenCalledOnce();
  });

  it("finds chapters and people with one search, and puts who is picked in To with the words kept", async () => {
    api.answers[PATHS.people] = { people: [KAI] };
    open();
    await userEvent.type(await search(), "delta");
    expect(screen.queryByText("Alpha Theta Rho")).toBeNull();
    const people = (await screen.findByText(WORDS.people)).closest("section")!;
    expect(
      within(people).getByText("President, Delta Nu Rho"),
    ).toBeInTheDocument();
    // Their letters are on their face: the row stands beside other chapters'.
    expect(within(people).getByText("ΔΝΡ")).toBeInTheDocument();
    await userEvent.click(await chapter("Kai Reyes"));
    expect(on.picked).toHaveBeenCalledOnce();
    expect(readNewMessageDraft("me", "chapter")).toMatchObject({
      to: [{ user_id: "kai", chapter: { id: "delta" } }],
      text: "hello there",
    });
  });

  it("keeps the search while one of what it found is open", async () => {
    open();
    await userEvent.type(await search(), "delta");
    await userEvent.click(await chapter("Delta Nu Rho"));
    await userEvent.click(
      screen.getByRole("button", { name: backLabel(WORDS.otherChapters) }),
    );
    expect(await search()).toHaveValue("delta");
  });

  it("clears the search on Escape, then goes back", async () => {
    open();
    await userEvent.type(await search(), "delta{Escape}");
    expect(await search()).toHaveValue("");
    expect(on.back).not.toHaveBeenCalled();
    await userEvent.keyboard("{Escape}");
    expect(on.back).toHaveBeenCalledOnce();
  });

  it("says when nothing matches, and keeps the chapters found when people couldn't be searched", async () => {
    open();
    await userEvent.type(await search(), "zzz");
    expect(
      await screen.findByText(dmSearchNoMatches("zzz", "everywhere")),
    ).toBeInTheDocument();
    api.answers[PATHS.people] = 500;
    await userEvent.clear(await search());
    await userEvent.type(await search(), "alpha");
    expect(await screen.findByText(WORDS.peopleFailed)).toBeInTheDocument();
    expect(await chapter("Alpha Theta Rho")).toBeInTheDocument();
  });

  it.each([
    ["Frapp hasn't checked", { state: "unchecked" }, SHARED_UNCHECKED_REFUSAL],
    ["has nobody to write to", { state: "open" }, WORDS.noChapters],
  ])(
    "says so, with nothing to search, for a chapter that %s",
    async (_who, list, line) => {
      api.answers[PATHS.list] = { ...list, chapters: [] };
      open();
      expect(await screen.findByText(line)).toBeInTheDocument();
      expect(screen.queryByRole("searchbox")).toBeNull();
    },
  );

  it("holds its place while it loads, and offers another try when it didn't", async () => {
    api.answers[PATHS.list] = "never";
    open();
    expect(
      await screen.findByRole("status", { name: WORDS.chaptersLoading }),
    ).toBeInTheDocument();
    cleanup();
    api.answers[PATHS.list] = 500;
    open();
    expect(await screen.findByText(WORDS.chaptersFailed)).toBeInTheDocument();
    api.answers[PATHS.list] = LIST;
    await userEvent.click(
      screen.getByRole("button", { name: ERROR_CARD_WORDS.retry }),
    );
    expect(await chapter("Delta Nu Rho")).toBeInTheDocument();
  });
});

describe("one other chapter", () => {
  it("says whose it is once, then its officers by what they do", async () => {
    open("delta");
    expect(
      await screen.findByRole("heading", { name: "Delta Nu Rho" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Westfield University")).toBeInTheDocument();
    // On the plate alone: nobody under it wears them too.
    expect(screen.getAllByText("ΔΝΡ")).toHaveLength(1);
    const exec = screen.getByText(WORDS.execBoard).closest("section")!;
    expect(within(exec).getByText("Kai Reyes")).toBeInTheDocument();
    expect(within(exec).getByText("President")).toBeInTheDocument();
    const officers = screen.getByText(WORDS.officers).closest("section")!;
    await userEvent.click(
      within(officers).getByRole("button", { name: "Dee Alvarez" }),
    );
    expect(inTo()).toEqual(["dee"]);
    expect(on.picked).toHaveBeenCalledOnce();
  });

  describe("Message all", () => {
    const board = (count: number) =>
      Array.from({ length: count }, (_, index) =>
        outsidePersonFixture({ user_id: `p${index}`, name: `Person ${index}` }),
      );
    const all = () => screen.queryByRole("button", { name: WORDS.messageAll });

    it("puts the whole exec board in To, with the words kept", async () => {
      api.answers[PATHS.delta] = { ...DELTA, exec: board(2) };
      open("delta");
      await screen.findByText("Person 0");
      expect(screen.getAllByText(WORDS.messageAll)).toHaveLength(1);
      expect(all()!.closest("section")).toHaveTextContent(WORDS.execBoard);
      await userEvent.click(all()!);
      expect(inTo()).toEqual(["p0", "p1"]);
      expect(readNewMessageDraft("me", "chapter").text).toBe("hello there");
      expect(on.picked).toHaveBeenCalledOnce();
    });

    it.each([
      ["isn't there for one person", board(1), false],
      ["is there for as many as a group holds", board(19), true],
      ["isn't there for one more than that", board(20), false],
      [
        "isn't there with someone who can't be in a group",
        [...board(2), outsidePersonFixture({ user_id: "x", can_group: false })],
        false,
      ],
    ])("%s", async (_what, exec, offered) => {
      api.answers[PATHS.delta] = { ...DELTA, exec };
      open("delta");
      await screen.findByText(WORDS.execBoard);
      expect(all() !== null).toBe(offered);
    });
  });

  it("lists members who can be found last, by name alone", async () => {
    open("delta");
    const row = await chapter("Ana Flores");
    const members = screen.getByText(WORDS.members).closest("section")!;
    expect(within(members).getAllByRole("listitem")).toHaveLength(1);
    expect(within(members).getByRole("listitem")).toHaveTextContent(
      /^Ana Flores$/,
    );
    await userEvent.click(row);
    expect(inTo()).toEqual(["ana"]);
  });

  it.each([
    ["they sent", { received: [receivedRequestFixture("q-1")], sent: [] }],
    ["sent to them", { received: [], sent: [sentRequestFixture("q-1")] }],
  ])(
    "opens the request %s that waits rather than another",
    async (_whose, requests) => {
      api.answers["/v1/shared-conversations"] = sharedListFixture([], {
        requests,
      });
      open("delta");
      await vi.waitFor(async () => {
        await userEvent.click(await chapter("Kai Reyes"));
        expect(on.request).toHaveBeenCalledWith("q-1");
      });
    },
  );

  it("says so for someone already asked from another device, and picks nobody", async () => {
    api.answers[PATHS.delta] = {
      ...DELTA,
      exec: [{ ...KAI, reach: "sent" }],
    };
    open("delta");
    await userEvent.click(await chapter("Kai Reyes"));
    expect(toasts.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: WORDS.alreadyAsked }),
    );
    expect(on.picked).not.toHaveBeenCalled();
    expect(inTo()).toEqual([]);
  });

  it("goes back to the list on Escape, wherever the focus is", async () => {
    open("delta");
    await screen.findByRole("heading", { name: "Delta Nu Rho" });
    act(() => (document.activeElement as HTMLElement).blur());
    await userEvent.keyboard("{Escape}");
    expect(await chapter("Alpha Theta Rho")).toBeInTheDocument();
    expect(on.back).not.toHaveBeenCalled();
  });

  it("says there is nobody to message in one that isn't theirs to see, loading before and trying again after a failure", async () => {
    api.answers[PATHS.delta] = "never";
    open("delta");
    expect(
      await screen.findByRole("status", { name: WORDS.chapterLoading }),
    ).toBeInTheDocument();
    cleanup();
    api.answers[PATHS.delta] = 404;
    open("delta");
    expect(await screen.findByText(WORDS.noPeople)).toBeInTheDocument();
    cleanup();
    api.answers[PATHS.delta] = 500;
    open("delta");
    expect(await screen.findByText(WORDS.chapterFailed)).toBeInTheDocument();
  });
});
