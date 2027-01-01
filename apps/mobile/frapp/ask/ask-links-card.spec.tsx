import { FrappClientProvider } from "@repo/hooks";
import type { AskAnswer, AskLink } from "@repo/validation";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pressByLabel } from "@/test/press-by-label";
import { screenText } from "@/test/screen-text";

/**
 * The links under an answer on the phone (#8555), web's
 * `ask-links-card.spec.tsx`: what the card says, and the presses that reach
 * each action. What each action writes is
 * `packages/hooks/src/use-ask-links.spec.tsx`'s and `link-filing.spec.tsx`'s.
 */

const spies = vi.hoisted(() => ({
  toast: vi.fn(),
  openBodyLink: vi.fn(),
  openLinkedPath: vi.fn(),
  copyText: vi.fn(),
  words: null as string | null,
}));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/ui/phone/toast", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/ui/phone/toast")>()),
  toast: spies.toast,
}));
vi.mock("@repo/ui/phone/copy", () => ({ copyText: spies.copyText }));
vi.mock("@/frapp/chat/open-link", () => ({
  openBodyLink: spies.openBodyLink,
  openLinkedPath: spies.openLinkedPath,
}));
vi.mock("@/frapp/chat/send-in-chat-picker", () => ({
  SendInChatPicker: ({ words }: { words: string }) => {
    spies.words = words;
    return null;
  },
}));

import { AskLinksCard } from "@/frapp/ask/ask-links-card";
import { threadPath } from "@/frapp/shell/places";
import { FrappUi } from "@/frapp/ui/provider";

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
  filing: {} as Record<string, unknown>,
  added: { ok: true } as { ok: boolean; message?: string },
  permissions: ["tasks:manage"],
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

describe("AskLinksCard", () => {
  let tree: ReactTestRenderer | undefined;
  const { find, press } = pressByLabel(() => tree!);
  const said = () => screenText(tree!);
  /** The reads answer, and what they bring is drawn. */
  const settle = () =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });

  const draw = async (
    links: AskLink[],
    { task = false, sources = SOURCES } = {},
  ) => {
    const answer = {
      sources,
      links,
      link_task: task ? { id: TASK, title: "Fill out the form" } : null,
    } as unknown as AskAnswer;
    await act(async () => {
      tree = create(
        <FrappClientProvider
          client={client as never}
          chapterId="chap-1"
          userId="me"
        >
          <QueryClientProvider
            client={
              new QueryClient({
                defaultOptions: { queries: { retry: false } },
              })
            }
          >
            <FrappUi>
              <AskLinksCard answer={answer} links={links} />
            </FrappUi>
          </QueryClientProvider>
        </FrappClientProvider>,
      );
    });
    await settle();
  };

  beforeEach(() => {
    vi.clearAllMocks();
    spies.words = null;
    api.added = { ok: true };
    api.permissions = ["tasks:manage"];
    api.image = null;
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
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  it("says what the link is, where it goes and who posted it, and opens it", async () => {
    await draw([link(DRIVE, { title: "Waiver.pdf" })]);
    expect(said()).toContain("Waiver.pdf");
    expect(said()).toContain("Google Drive");
    expect(said()).toContain("Jordan Lee in #cabinet");
    await press(/^Waiver\.pdf/);
    expect(spies.openBodyLink).toHaveBeenCalledWith(DRIVE);
  });

  it("shows the preview picture of the message it was posted in", async () => {
    api.image = "https://pictures.test/waiver.png";
    await draw([link(DRIVE, { title: "Waiver.pdf", has_image: true })]);
    await settle();
    expect(
      tree!.root.findAll(
        (node) =>
          (node.props.source as { uri?: string } | undefined)?.uri ===
          api.image,
      ).length,
    ).toBeGreaterThan(0);
  });

  it("asks again where the file could go when that couldn't be read", async () => {
    api.permissions = ["chapter_docs:upload"];
    client.POST.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await draw([link(DRIVE, { title: "Waiver.pdf" })]);
    await settle();
    await press("Add to Documents");
    await press("Try again");
    await settle();
    expect(said()).toContain("The same people who saw the link in #cabinet.");
  });

  it("adds it to the suggested folder in two presses, then opens it there", async () => {
    await draw([link(DRIVE, { title: "Waiver.pdf" })]);
    await press("Add to Documents");
    await settle();
    expect(said()).toContain("Suggested");
    expect(said()).toContain("The same people who saw the link in #cabinet.");
    await press("Add");
    await settle();
    expect(client.POST).toHaveBeenCalledWith("/v1/google-drive-links", {
      body: { link: DRIVE, folder: "Cabinet" },
    });
    expect(spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Added to Cabinet" }),
    );
    expect(said()).not.toContain("Suggested");
    await press("In Documents");
    expect(spies.openLinkedPath).toHaveBeenCalledWith(
      "/resource-file?id=d1&opened=ask",
    );
  });

  it("warns before a wider folder, and narrows this file alone", async () => {
    await draw([link(DRIVE)]);
    await press("Add to Documents");
    await settle();
    await press(/^Bylaws/);
    expect(said()).toContain(
      "Everyone in the chapter will see it. The link was only in #cabinet.",
    );
    await press("Permissions, Same as folder");
    await press(/^Only people who can see #cabinet/);
    await press("Back");
    expect(said()).toContain("Only people who can see #cabinet will see it.");
    await press("Add");
    await settle();
    expect(client.POST).toHaveBeenCalledWith("/v1/google-drive-links", {
      body: { link: DRIVE, folder: "Bylaws", who_can_see: ["role:cab"] },
    });
  });

  it("says why a file couldn't be added on the card, with the button still there", async () => {
    api.added = { ok: false, message: "Frapp can’t open that file." };
    await draw([link(DRIVE)]);
    await press("Add to Documents");
    await settle();
    await press("Add");
    await settle();
    expect(said()).toContain("Frapp can’t open that file.");
    expect(find("Add to Documents").length).toBeGreaterThan(0);
  });

  it("puts the task its answer cites first behind the dots", async () => {
    await draw([link(DRIVE, { title: "Waiver.pdf" })], { task: true });
    expect(find(/^Attach to/)).toHaveLength(0);
    await press("More for Waiver.pdf");
    expect(client.PATCH).not.toHaveBeenCalled();
    await press("Attach to Fill out the form");
    await settle();
    expect(client.PATCH).toHaveBeenCalledTimes(1);
    expect(spies.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Attached to Fill out the form",
        action: expect.objectContaining({ label: "Undo" }),
      }),
    );
  });

  it("has no button for a member who can't add, and keeps the dots", async () => {
    api.filing = { ...api.filing, places: [], suggested_folder_id: null };
    await draw([link(DRIVE, { title: "Waiver.pdf" })]);
    expect(find("Add to Documents")).toHaveLength(0);
    await press("More for Waiver.pdf");
    await press("Go to message");
    expect(spies.openLinkedPath).toHaveBeenCalledWith(
      expect.stringContaining("m1"),
    );
  });

  it("opens a reply in its thread, as its source does (#9330)", async () => {
    await draw([link(DRIVE, { title: "Waiver.pdf" })], {
      sources: SOURCES.map((source) => ({
        ...source,
        target: { ...source.target!, thread_root_id: "m0" },
      })),
    });
    await press("More for Waiver.pdf");
    await press("Go to message");
    expect(spies.openLinkedPath).toHaveBeenCalledWith(
      threadPath("c1", "m0", "m1"),
    );
  });

  it("sends or copies the whole address", async () => {
    await draw([link(FORM, { title: "Sign up" })]);
    await press("More for Sign up");
    await press("Copy link");
    expect(spies.copyText).toHaveBeenCalledWith(
      FORM,
      "Link copied",
      "Answer link",
    );
    await press("More for Sign up");
    await press("Send in chat");
    expect(spies.words).toBe(FORM);
  });

  it("gives several links a short row each, with Add to Documents behind the dots", async () => {
    await draw([
      link(DRIVE, { title: "Waiver.pdf" }),
      link(FORM, { title: "Sign up" }),
    ]);
    expect(said()).toContain("Google Drive · Jordan Lee in #cabinet");
    expect(find("Add to Documents")).toHaveLength(0);
    await press("More for Waiver.pdf");
    await press("Add to Documents");
    await settle();
    expect(said()).toContain("Suggested");
  });
});
