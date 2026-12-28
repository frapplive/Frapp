import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AskAnswer, AskSource } from "@repo/validation";
import { createHookWrapper } from "./test-utils";
import {
  askLinkRows,
  useAskLinkActions,
  useAskLinkPicture,
  useAskLinks,
  useAskLinkTask,
} from "./use-ask-links";

const DRIVE = "https://drive.google.com/file/d/1AbC_dEf-GhIjKlMnOp/view";
const FORM = "https://forms.gle/abc123";
const ORIGIN = "https://app.example.test";
const EVENT_ID = "11111111-1111-4111-8111-111111111111";
const TASK_ID = "22222222-2222-4222-8222-222222222222";

const ok = (data: unknown) => ({
  data,
  error: undefined,
  response: { ok: true, status: 200 },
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
] as unknown as AskSource[];

const link = (url: string, title: string | null = null) =>
  ({ url, title, source: 0, has_image: false }) as NonNullable<
    AskAnswer["links"]
  >[number];

const FILING = {
  document: null,
  places: [{ folder_id: null, reach: "same" }],
  suggested_folder_id: null,
  channel: { id: "c1", name: "cabinet", who_can_see: null },
};

/** What the server holds for the task, changed by each PATCH. */
function server(
  attachments: unknown[] = [],
  {
    permissions = ["tasks:manage"],
    filing = FILING as unknown,
    status = "TODO",
  } = {},
) {
  const held = { attachments };
  const GET = vi.fn((path: string) =>
    Promise.resolve(
      ok(
        path === "/v1/tasks/{id}"
          ? {
              id: TASK_ID,
              title: "Fill out the form",
              status,
              stored_status: status,
              due_date: "2026-12-20",
              assignee_id: "me",
              attachments: held.attachments,
            }
          : { permissions },
      ),
    ),
  );
  const PATCH = vi.fn((_: string, { body }: { body: typeof held }) => {
    held.attachments = body.attachments;
    return Promise.resolve(ok(undefined));
  });
  const POST = vi.fn(() => Promise.resolve(ok(filing)));
  return { held, client: { GET, PATCH, POST } };
}

function actions(
  api: ReturnType<typeof server>,
  url = DRIVE,
  linkTask: AskAnswer["link_task"] = {
    id: TASK_ID,
    title: "Fill out the form",
  },
) {
  const say = vi.fn();
  const answer = { links: [link(url, "Waiver.pdf")], link_task: linkTask };
  const row = askLinkRows(answer.links, SOURCES)[0]!;
  let task: ReturnType<typeof useAskLinkTask>;
  const { result } = renderHook(
    () => {
      task = useAskLinkTask(answer);
      return useAskLinkActions(row, task, say);
    },
    {
      wrapper: createHookWrapper({ client: api.client, chapterId: "chap-1" }),
    },
  );
  return { result, say, task: () => task };
}

describe("askLinkRows", () => {
  it("says what each link is, and who posted it where", () => {
    const [named, form] = askLinkRows(
      [link(DRIVE, "Waiver.pdf"), link(FORM)],
      SOURCES,
    );
    expect(named).toMatchObject({
      name: "Waiver.pdf",
      site: "Google Drive",
      mark: "drive",
      message: { channelId: "c1", messageId: "m1" },
    });
    expect(named!.from).toBe("Jordan Lee in #cabinet");
    expect(form).toMatchObject({ mark: "form", site: "forms.gle" });
  });
});

describe("useAskLinkPicture", () => {
  const message = { channelId: "c1", messageId: "m1" };
  const read = (has_image: boolean, posted: typeof message | null) => {
    const GET = vi.fn(() =>
      Promise.resolve(ok({ m1: "https://signed.example.test/p.jpg" })),
    );
    const { result } = renderHook(
      () =>
        useAskLinkPicture({
          link: { ...link(FORM), has_image },
          message: posted,
        }),
      { wrapper: createHookWrapper({ client: { GET }, chapterId: "chap-1" }) },
    );
    return { GET, result };
  };

  it("is on its way, then the picture from the message", async () => {
    const { result } = read(true, message);
    expect(result.current).toBeNull();
    await waitFor(() =>
      expect(result.current).toBe("https://signed.example.test/p.jpg"),
    );
  });

  it("asks for nothing where there is none to show", () => {
    for (const { GET, result } of [read(false, message), read(true, null)]) {
      expect(result.current).toBeUndefined();
      expect(GET).not.toHaveBeenCalled();
    }
  });
});

describe("useAskLinks", () => {
  const read = (state: "ok" | "unavailable") => ({
    POST: vi.fn(
      (_: string, { body }: { body: { targets: { event_id: string }[] } }) =>
        Promise.resolve(
          ok({
            links: body.targets.map(({ event_id }) => ({
              key: `event:${event_id}`,
              state,
              ...(state === "ok" ? { title: "Winter formal" } : {}),
            })),
          }),
        ),
    ),
  });
  const event = `${ORIGIN}/events?event=${EVENT_ID}`;
  const names = (client: ReturnType<typeof read>, url: string) =>
    renderHook(() => useAskLinks({ links: [link(url)] }, [ORIGIN]), {
      wrapper: createHookWrapper({ client, chapterId: "chap-1" }),
    }).result;

  it("names a link to something in Frapp as that thing reads now", async () => {
    const result = names(read("ok"), event);
    await waitFor(() => expect(result.current[0]!.title).toBe("Winter formal"));
  });

  it("gives away no name for one this member can't open", async () => {
    const client = read("unavailable");
    const result = names(client, event);
    await waitFor(() => expect(client.POST).toHaveBeenCalled());
    expect(result.current[0]!.title).toBeNull();
  });

  it("asks nothing about another site", () => {
    const client = read("ok");
    expect(names(client, DRIVE).current).toEqual([link(DRIVE)]);
    expect(client.POST).not.toHaveBeenCalled();
  });

  it("keeps the same list while the answer is only read again", () => {
    const client = read("ok");
    const { result, rerender } = renderHook(
      () => useAskLinks({ links: [link(DRIVE, "Waiver.pdf")] }, [ORIGIN]),
      { wrapper: createHookWrapper({ client, chapterId: "chap-1" }) },
    );
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});

describe("useAskLinkActions", () => {
  const settled = async (made: ReturnType<typeof actions>, action: string) =>
    waitFor(() => expect(made.result.current.actions).toContain(action));

  it("offers Documents and the task first, then what every link has", async () => {
    const made = actions(server());
    await settled(made, "add");
    await settled(made, "attach");
    expect(made.result.current.actions).toEqual([
      "add",
      "attach",
      "send",
      "message",
      "copy",
    ]);
  });

  it("leaves out what this member or this link can't do", async () => {
    const nowhere = actions(server([], { permissions: [] }), FORM);
    await waitFor(() =>
      expect(nowhere.result.current.actions).toEqual([
        "send",
        "message",
        "copy",
      ]),
    );
    const reader = actions(
      server([], { filing: { ...FILING, places: [] }, status: "COMPLETED" }),
    );
    await waitFor(() => expect(reader.result.current.task).not.toBeNull());
    expect(reader.result.current.actions).toEqual(["send", "message", "copy"]);
  });

  it("never reads the task for a member who can't change tasks", async () => {
    const api = server([], { permissions: [] });
    const made = actions(api);
    await settled(made, "add");
    expect(api.client.GET.mock.calls.map(([path]) => path)).not.toContain(
      "/v1/tasks/{id}",
    );
  });

  it("attaches on a press, keeps what was there, and takes it off again", async () => {
    const other = { kind: "later", id: "x", note: "kept as it came" };
    const api = server([other]);
    const made = actions(api);
    await settled(made, "attach");
    expect(api.client.PATCH).not.toHaveBeenCalled();

    act(() => made.result.current.attach());
    await waitFor(() => expect(made.say).toHaveBeenCalledTimes(1));
    expect(api.held.attachments).toEqual([
      other,
      expect.objectContaining({ kind: "link", url: DRIVE }),
    ]);
    await settled(made, "on-task");

    const said = made.say.mock.calls[0]![0];
    expect(said.line).toBe("Attached to Fill out the form");
    act(() => said.action.onAction());
    await settled(made, "attach");
    expect(api.held.attachments).toEqual([other]);
  });

  it("makes one change at a time, so no link sent meanwhile is lost", async () => {
    const api = server();
    const made = actions(api);
    await settled(made, "attach");
    const release: (() => void)[] = [];
    const write = api.client.PATCH.getMockImplementation()!;
    api.client.PATCH.mockImplementation(async (path, sent) => {
      await new Promise<void>((done) => release.push(done));
      return write(path, sent);
    });
    // Two links of one card, attached before the first has landed.
    act(() => {
      void made.task().attach({ url: DRIVE, title: "Waiver.pdf" });
      void made.task().attach({ url: FORM, title: "Sign-up" });
    });
    expect(made.result.current.attaching).toBe(true);
    await waitFor(() => expect(release).toHaveLength(1));
    act(() => release[0]!());
    await waitFor(() => expect(release).toHaveLength(2));
    act(() => release[1]!());
    await waitFor(() => expect(made.result.current.attaching).toBe(false));
    expect(api.held.attachments).toEqual([
      expect.objectContaining({ url: DRIVE }),
      expect.objectContaining({ url: FORM }),
    ]);
  });

  it("holds the buttons' place for someone who will most likely have them", async () => {
    const upload = ["tasks:manage", "chapter_docs:upload"];
    const api = server([], { permissions: upload });
    let answer = () => {};
    api.client.POST.mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = () => resolve(ok(FILING));
        }),
    );
    const made = actions(api);
    await waitFor(() =>
      expect(made.result.current.awaited.documents).toBe(true),
    );
    expect(made.result.current.actions).not.toContain("add");
    act(() => answer());
    await settled(made, "add");
    expect(made.result.current.awaited.documents).toBe(false);

    const reader = actions(server([], { permissions: [] }));
    expect(reader.result.current.awaited).toEqual({
      documents: false,
      task: false,
    });
  });

  it("still offers Documents to an uploader when the folders couldn't be asked for", async () => {
    const failing = (permissions: string[]) => {
      const api = server([], { permissions });
      api.client.POST.mockRejectedValueOnce(new TypeError("Failed to fetch"));
      return actions(api);
    };
    const made = failing(["chapter_docs:upload"]);
    await settled(made, "add");
    expect(made.result.current.filing).toBeNull();
    act(() => made.result.current.askAgain());
    await waitFor(() => expect(made.result.current.filing).toEqual(FILING));
  });

  it("shows a refusal under the link, and nothing as done", async () => {
    const api = server();
    api.client.PATCH.mockResolvedValue({
      data: undefined,
      error: { statusCode: 403, message: "You can’t edit this task." },
      response: { ok: false, status: 403 },
    } as never);
    const made = actions(api);
    await settled(made, "attach");
    act(() => made.result.current.attach());
    await waitFor(() =>
      expect(made.result.current.failure).toBe("You can’t edit this task."),
    );
    expect(made.say).not.toHaveBeenCalled();
    act(() => made.result.current.clearFailure());
    expect(made.result.current.failure).toBeNull();
  });

  it("opens what it already is once it has been added", async () => {
    const made = actions(server());
    await settled(made, "add");
    act(() =>
      made.result.current.added({ id: "d1", title: "Waiver" }, "Added to Rush"),
    );
    await settled(made, "in-documents");
    expect(made.result.current.document).toEqual({ id: "d1", title: "Waiver" });
    expect(made.say).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Added to Rush" }),
    );
  });
});
