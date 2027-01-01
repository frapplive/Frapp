import { FrappClientProvider } from "@repo/hooks";
import type { AskAnswer, AskLink } from "@repo/validation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskLinksCard } from "./ask-links-card";
import { SourceOpened } from "./ask-sources";

/**
 * The links under an answer (#8555): what the card says, and the presses
 * that reach each action. What each action writes is
 * `packages/hooks/src/use-ask-links.spec.tsx`'s and `link-filing.spec.tsx`'s.
 */

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("@repo/ui/web/toast", () => ({ toast }));
const picker = vi.hoisted(() => ({ words: null as string | null }));
vi.mock("../chat/send-in-chat-picker", () => ({
  SendInChatPicker: ({ words }: { words: string }) => {
    picker.words = words;
    return null;
  },
}));

const card = vi.hoisted(() => ({ width: null as number | null }));
vi.mock("../ui/element-width", () => ({
  useElementWidth: () => ({ ref: { current: null }, width: card.width }),
}));

const DRIVE = "https://drive.google.com/file/d/1AbC_dEf-GhIjKlMnOp/view";
const FORM = "https://forms.gle/abc123";
const TASK = "22222222-2222-4222-8222-222222222222";

const link = (url: string, over: Partial<AskLink> = {}): AskLink => ({
  url,
  title: null,
  source: 0,
  has_image: false,
  ...over,
});

const SOURCES = [
  {
    id: "s1",
    kind: "chat",
    title: "#cabinet",
    detail: null,
    author: "Jordan Lee",
    date: null,
    target: { type: "message", channel_id: "c1", message_id: "m1" },
  },
] as unknown as AskAnswer["sources"];

const FOLDERS = [
  { id: "f1", name: "Bylaws", who_can_see: null },
  { id: "f2", name: "Cabinet", who_can_see: ["role:cab"] },
].map((folder) => ({
  chapter_id: "chap-1",
  sort_order: 0,
  created_at: "2026-11-01T00:00:00Z",
  pinned_at: null,
  can_edit: [],
  can_manage: [],
  my_level: "edit",
  my_can_add: true,
  drive_folder_id: null,
  minutes_series_key: null,
  ...folder,
}));

const api = {
  permissions: ["tasks:manage"],
  filing: {} as Record<string, unknown>,
  added: { ok: true } as { ok: boolean; message?: string },
  image: null as string | null,
};

const answered = (data: unknown) => ({
  data,
  error: undefined,
  response: { ok: true, status: 200 },
});

const client = {
  GET: vi.fn(async (path: string) => {
    if (path === "/v1/tasks/{id}") {
      return answered({
        id: TASK,
        title: "Fill out the form",
        status: "TODO",
        stored_status: "TODO",
        due_date: "2026-12-19",
        assignee_id: "me",
        attachments: [],
      });
    }
    if (path.endsWith("folders")) return answered(FOLDERS);
    if (path.endsWith("link-preview-images")) {
      return answered({ m1: api.image });
    }
    if (path.endsWith("permissions")) {
      return answered({ permissions: api.permissions });
    }
    return answered({
      options: [
        {
          entry: "role:cab",
          kind: "role",
          id: "cab",
          name: "Cabinet",
          color: null,
          tier_id: null,
          user_ids: [],
        },
      ],
      always: [],
    });
  }),
  PATCH: vi.fn(async () => answered(undefined)),
  POST: vi.fn(async (path: string) => {
    if (path.endsWith("filing")) return answered(api.filing);
    if (!api.added.ok) {
      return {
        data: undefined,
        error: { statusCode: 400, message: api.added.message },
        response: { ok: false, status: 400 },
      };
    }
    // What the server says of the link from here on.
    const document = { id: "d1", title: "Waiver.pdf" };
    api.filing = { ...api.filing, document, places: [] };
    return answered(document);
  }),
};

function draw(
  links: AskLink[],
  {
    task = false,
    opened = vi.fn(),
  }: { task?: boolean; opened?: () => void } = {},
) {
  const answer = {
    sources: SOURCES,
    links,
    link_task: task ? { id: TASK, title: "Fill out the form" } : null,
  } as unknown as AskAnswer;
  render(
    <FrappClientProvider
      client={client as never}
      chapterId="chap-1"
      userId="me"
    >
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <SourceOpened value={opened}>
          <AskLinksCard answer={answer} links={links} />
        </SourceOpened>
      </QueryClientProvider>
    </FrappClientProvider>,
  );
  return { opened };
}

const more = (name: string) =>
  screen.getByRole("button", { name: `More for ${name}` });
const rows = () =>
  screen.getAllByRole("menuitem").map((item) => item.textContent);

beforeEach(() => {
  vi.clearAllMocks();
  api.image = null;
  picker.words = null;
  card.width = null;
  api.permissions = ["tasks:manage"];
  api.added = { ok: true };
  api.filing = {
    document: null,
    places: [
      { folder_id: "f1", reach: "wider" },
      { folder_id: "f2", reach: "same" },
    ],
    suggested_folder_id: "f2",
    channel: { id: "c1", name: "cabinet", who_can_see: ["role:cab"] },
  };
});

describe("AskLinksCard", () => {
  it("says what the link is, where it goes, and who posted it", async () => {
    draw([link(DRIVE, { title: "Waiver.pdf" })]);
    const card = screen.getByRole("list", { name: "Links" });
    const open = within(card).getByRole("link", { name: "Waiver.pdf" });
    expect(open).toHaveAttribute("href", DRIVE);
    expect(open).toHaveAttribute("target", "_blank");
    expect(open).toHaveAttribute("rel", "noopener noreferrer");
    expect(card).toHaveTextContent("Google Drive");
    expect(card).toHaveTextContent("Jordan Lee in #cabinet");
    expect(
      await screen.findByRole("button", { name: "Add to Documents" }),
    ).toBeInTheDocument();
  });

  it("shows the preview picture of the message it was posted in", async () => {
    api.image = "https://pictures.test/waiver.png";
    draw([link(DRIVE, { title: "Waiver.pdf", has_image: true })]);
    await waitFor(() =>
      expect(document.querySelector("img")).toHaveAttribute("src", api.image),
    );
    const asked = client.GET.mock.calls.concat(client.POST.mock.calls);
    expect(JSON.stringify(asked)).toContain("m1");
  });

  it("says it couldn't ask where the file could go, and asks again there", async () => {
    const user = userEvent.setup();
    api.permissions = ["chapter_docs:upload"];
    client.POST.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    draw([link(DRIVE, { title: "Waiver.pdf" })]);
    await user.click(
      await screen.findByRole("button", { name: "Add to Documents" }),
    );
    const panel = await screen.findByRole("dialog", {
      name: "Add to Documents",
    });
    await user.click(within(panel).getByRole("button", { name: "Try again" }));
    expect(
      await within(panel).findByRole("option", { name: /Cabinet.*chosen/ }),
    ).toBeInTheDocument();
  });

  it("keeps the dots where they are when the buttons come", async () => {
    api.permissions = ["chapter_docs:upload"];
    let answer = () => {};
    client.POST.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(answered(api.filing) as never);
        }),
    );
    draw([link(DRIVE, { title: "Waiver.pdf" })]);
    // The row is held once it is known they add files.
    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
    const dots = more("Waiver.pdf");
    answer();
    await screen.findByRole("button", { name: "Add to Documents" });
    expect(more("Waiver.pdf")).toBe(dots);
  });

  it("adds it to the suggested folder in two presses, then opens it there", async () => {
    const user = userEvent.setup();
    draw([link(DRIVE, { title: "Waiver.pdf" })]);
    await user.click(
      await screen.findByRole("button", { name: "Add to Documents" }),
    );
    const panel = await screen.findByRole("dialog", {
      name: "Add to Documents",
    });
    expect(
      await within(panel).findByRole("option", { name: /Cabinet.*chosen/ }),
    ).toBeInTheDocument();
    expect(panel).toHaveTextContent(
      "The same people who saw the link in #cabinet.",
    );
    await user.click(within(panel).getByRole("button", { name: "Add" }));
    expect(
      await screen.findByRole("link", { name: "In Documents" }),
    ).toHaveAttribute("href", "/documents?document=d1");
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Added to Cabinet" }),
    );
  });

  it("warns before a wider folder, and narrows this file alone", async () => {
    const user = userEvent.setup();
    draw([link(DRIVE)]);
    await user.click(
      await screen.findByRole("button", { name: "Add to Documents" }),
    );
    const panel = await screen.findByRole("dialog", {
      name: "Add to Documents",
    });
    await user.click(
      await within(panel).findByRole("option", { name: /Bylaws/ }),
    );
    expect(panel).toHaveTextContent(
      "Everyone in the chapter will see it. The link was only in #cabinet.",
    );
    await user.click(
      await within(panel).findByRole("button", { name: /Permissions/ }),
    );
    await user.click(
      within(panel).getByRole("radio", {
        name: "Only people who can see #cabinet",
      }),
    );
    await user.click(within(panel).getByRole("button", { name: "Back" }));
    expect(panel).toHaveTextContent(
      "Only people who can see #cabinet will see it.",
    );
    await user.click(within(panel).getByRole("button", { name: "Add" }));
    await waitFor(() =>
      expect(client.POST).toHaveBeenCalledWith("/v1/google-drive-links", {
        body: { link: DRIVE, folder: "Bylaws", who_can_see: ["role:cab"] },
      }),
    );
  });

  it("says why a file couldn't be added on the card, with the button still there", async () => {
    const user = userEvent.setup();
    api.added = { ok: false, message: "Frapp can’t open that file." };
    draw([link(DRIVE)]);
    await user.click(
      await screen.findByRole("button", { name: "Add to Documents" }),
    );
    await user.click(await screen.findByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Frapp can’t open that file.",
    );
    expect(
      screen.getByRole("button", { name: "Add to Documents" }),
    ).toBeInTheDocument();
  });

  it("offers the task its answer cites, and only on a press", async () => {
    const user = userEvent.setup();
    draw([link(FORM)], { task: true });
    const attach = await screen.findByRole("button", {
      name: "Attach to task",
    });
    expect(client.PATCH).not.toHaveBeenCalled();
    await user.click(attach);
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Attached to Fill out the form",
          action: expect.objectContaining({ label: "Undo" }),
        }),
      ),
    );
  });

  it("keeps one button in the side panel, with the task first behind the dots", async () => {
    const user = userEvent.setup();
    card.width = 320;
    draw([link(DRIVE, { title: "Waiver.pdf" })], { task: true });
    await screen.findByRole("button", { name: "Add to Documents" });
    expect(screen.queryByRole("button", { name: "Attach to task" })).toBeNull();
    await waitFor(async () => {
      await user.click(more("Waiver.pdf"));
      expect(rows()).toEqual([
        "Attach to Fill out the form",
        "Send in chat",
        "Go to message",
        "Copy link",
      ]);
    });
  });

  it("has no buttons for a member who can do neither, and keeps the dots", async () => {
    const user = userEvent.setup();
    api.filing = { ...api.filing, places: [], suggested_folder_id: null };
    const { opened } = draw([link(DRIVE, { title: "Waiver.pdf" })]);
    await waitFor(() => expect(client.POST).toHaveBeenCalled());
    expect(
      screen.queryByRole("button", { name: "Add to Documents" }),
    ).toBeNull();
    await user.click(more("Waiver.pdf"));
    expect(rows()).toEqual(["Send in chat", "Go to message", "Copy link"]);
    await user.click(screen.getByRole("menuitem", { name: "Go to message" }));
    expect(push).toHaveBeenCalledWith("/chat?channel=c1&message=m1");
    expect(opened).toHaveBeenCalledTimes(1);
  });

  it("sends the whole address in chat", async () => {
    const user = userEvent.setup();
    draw([link(FORM, { title: "Sign up" })]);
    await user.click(more("Sign up"));
    await user.click(screen.getByRole("menuitem", { name: "Send in chat" }));
    expect(picker.words).toBe(FORM);
  });

  it("gives several links a short row each, with everything behind the dots", async () => {
    const user = userEvent.setup();
    draw(
      [link(DRIVE, { title: "Waiver.pdf" }), link(FORM, { title: "Sign up" })],
      { task: true },
    );
    expect(screen.getByRole("list", { name: "Links" })).toHaveTextContent(
      "Google Drive · Jordan Lee in #cabinet",
    );
    expect(screen.queryByRole("button", { name: "Attach to task" })).toBeNull();
    await waitFor(async () => {
      await user.click(more("Waiver.pdf"));
      expect(rows()).toHaveLength(5);
    });
    expect(rows()).toEqual([
      "Add to Documents",
      "Attach to Fill out the form",
      "Send in chat",
      "Go to message",
      "Copy link",
    ]);
    await user.click(
      screen.getByRole("menuitem", { name: "Add to Documents" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Add to Documents" }),
    ).toBeInTheDocument();
  });
});
