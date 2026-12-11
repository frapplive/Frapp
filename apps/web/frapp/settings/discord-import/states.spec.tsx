import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The import's page states (#7697), ported from legacy
 * `discord-import-page.spec.tsx`: nothing imported, importing, deleting,
 * finished, and what didn't come over. The landing moment is
 * `arrival.spec.tsx`'s.
 */

const state = vi.hoisted(() => ({
  progress: vi.fn(),
  imports: undefined as unknown,
}));

vi.mock("@repo/hooks", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDiscordImports: () => ({ data: state.imports }),
  useDiscordImportProgress: (id: string, options: object) =>
    state.progress(id, options),
}));
// `useBotImportProgress` reads the progress hook at its own path.
vi.mock("@repo/hooks/use-discord-import", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDiscordImportProgress: (id: string, options: object) =>
    state.progress(id, options),
}));

import {
  DiscordImportRowValue,
  ImportDeleting,
  ImportFinished,
  ImportIssues,
  ImportLanding,
  ImportRunning,
} from "./states";

type Row = Parameters<typeof ImportRunning>[0]["row"];

const row = (id: string, status: string, guild: string | null) =>
  ({
    id,
    status,
    source: "bot",
    guild_name: guild,
    total_messages: 5307,
    imported_messages: 5307,
    channels_total: null as number | null,
    channels_done: null as number | null,
    messages_skipped: 0,
    attachments_imported: 0,
    warnings: [] as string[],
    error: null as string | null,
    created_at: "2026-09-28T18:06:33Z",
    completed_at: null as string | null,
  }) as unknown as Row;

const progress = {
  counts: { pending: 12, running: 1, completed: 3, failed: 1, skipped: 0 },
  categories: [] as unknown[],
  running: [
    {
      discord_channel_id: "c-rush",
      discord_channel_name: "rush",
      imported_count: 240,
      error: null,
      target_channel_id: "frapp-rush",
    },
  ],
  recent: [],
  failed: [],
};

const read = (data: unknown = progress, isPending = false) => ({
  data,
  isPending,
  isError: false,
  refetch: vi.fn(),
});

const n = (count: number) => count.toLocaleString("en-US");

/** A value row's figure, by the row's title. */
const rowValue = (title: string) =>
  (
    screen.getByText(title).closest('[role="listitem"]') as HTMLElement
  ).querySelector("[data-value]")?.textContent;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  state.progress.mockReturnValue(read());
  state.imports = undefined;
});

describe("ImportLanding", () => {
  const props = {
    botAvailable: true,
    onPick: vi.fn(),
    lastDeleted: null,
    onDismissDeleted: vi.fn(),
    unfinished: null,
    onDeleteUnfinished: vi.fn(),
    deleting: false,
  };

  it("offers the two ways in as rows, then what comes over", () => {
    const onPick = vi.fn();
    render(<ImportLanding {...props} onPick={onPick} />);

    expect(
      screen.getByRole("heading", { name: "How should it come over?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Recommended. Needs the Manage Server permission."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("From DiscordChatExporter on a computer."),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "What comes over" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Comes over" })).toHaveLength(
      2,
    );
    expect(
      screen.getByRole("button", { name: "Doesn't come over" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Messages, threads, files, reaction counts and categories come over, and private channels stay private. DMs, voice and who holds which role stay behind.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole("button", { name: "Connect your server" }),
    );
    expect(onPick).toHaveBeenLastCalledWith("bot");
    fireEvent.click(screen.getByRole("button", { name: "Upload an export" }));
    expect(onPick).toHaveBeenLastCalledWith("upload");
  });

  it("greys Connect, with its reason, where the bot is unavailable", () => {
    const onPick = vi.fn();
    render(<ImportLanding {...props} botAvailable={false} onPick={onPick} />);
    expect(
      screen.queryByRole("button", { name: "Connect your server" }),
    ).toBeNull();
    expect(screen.getByText("Connect your server")).toBeInTheDocument();
    expect(
      screen.getByText("Not available here. Upload an export instead."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByText("Connect your server"));
    expect(onPick).not.toHaveBeenCalled();
  });

  it("offers to delete an import set up and not started", () => {
    const onDeleteUnfinished = vi.fn();
    render(
      <ImportLanding
        {...props}
        unfinished={row("left", "draft", "Half-set-up server")}
        onDeleteUnfinished={onDeleteUnfinished}
      />,
    );
    expect(
      screen.getByText(
        "An import from Half-set-up server was set up and not started. Delete it to remove anything uploaded for it.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDeleteUnfinished).toHaveBeenCalled();
  });

  it("holds Delete on the unfinished import while a delete is in flight", () => {
    const onDeleteUnfinished = vi.fn();
    render(
      <ImportLanding
        {...props}
        unfinished={row("left", "draft", null)}
        onDeleteUnfinished={onDeleteUnfinished}
        deleting
      />,
    );
    expect(
      screen.getByText(
        "An import was set up and not started. Delete it to remove anything uploaded for it.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(onDeleteUnfinished).not.toHaveBeenCalled();
  });

  it("names the last import deleted until it is dismissed", () => {
    const onDismissDeleted = vi.fn();
    render(
      <ImportLanding
        {...props}
        lastDeleted={row("gone", "purged", "Deleted server")}
        onDismissDeleted={onDismissDeleted}
      />,
    );
    expect(
      screen.getByText("The import from Deleted server was deleted."),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismissDeleted).toHaveBeenCalled();
  });

  it("names a deleted import without a server as your Discord server", () => {
    render(
      <ImportLanding {...props} lastDeleted={row("gone", "purged", null)} />,
    );
    expect(
      screen.getByText("The import from your Discord server was deleted."),
    ).toBeInTheDocument();
  });
});

describe("ImportRunning", () => {
  const moving = {
    ...row("moving", "running", "Tau Nu Discord"),
    imported_messages: 12840,
    channels_total: 10,
    channels_done: 4,
  } as Row;

  const running = (over: Partial<Row> = {}, onStop = vi.fn()) =>
    render(
      <ImportRunning
        row={{ ...moving, ...over } as Row}
        onStop={onStop}
        stopping={false}
        channels={<div data-testid="channels" />}
      />,
    );

  it("counts the messages in, says it can be left, and offers Stop", () => {
    const onStop = vi.fn();
    running({}, onStop);

    expect(screen.getByText("Importing · Tau Nu Discord")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: `${n(12840)} messages in so far` }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "4 of 10 channels and threads done. You can close this tab. You'll get a notification when it finishes.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("40%")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute(
      "aria-valuenow",
      "40",
    );
    expect(screen.getByTestId("channels")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Stop import" }));
    expect(onStop).toHaveBeenCalled();
  });

  it("holds Stop while a stop is in flight", () => {
    const onStop = vi.fn();
    render(
      <ImportRunning row={moving} onStop={onStop} stopping channels={null} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Stop import" }));
    expect(onStop).not.toHaveBeenCalled();
  });

  it("says when it paused on a temporary problem, in place of the leave-it line (#1692)", () => {
    const note =
      "The import hit a temporary problem and paused. Try 2 of 5 starts in about a minute.";
    running({ error: note });
    expect(screen.getByText(new RegExp(note))).toBeInTheDocument();
    expect(screen.queryByText(/You can close this tab/)).toBeNull();
  });

  it("calls a queued import waiting to start, and names no channel", () => {
    running({ status: "ready" } as Partial<Row>);
    expect(
      screen.getByText("Waiting to start · Tau Nu Discord"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Now importing/)).toBeNull();
  });

  it("names the channel importing now, and lists each Discord category as a row", () => {
    state.progress.mockReturnValue(
      read({
        ...progress,
        categories: [
          { category: null, channels: 2, threads: 0, done: 1, failed: 0 },
          {
            category: "Notifications",
            channels: 3,
            threads: 630,
            done: 633,
            failed: 0,
          },
          {
            category: "Committees",
            channels: 11,
            threads: 28,
            done: 8,
            failed: 1,
          },
          { category: "Skipped", channels: 0, threads: 0, done: 0, failed: 0 },
        ],
      }),
    );
    running();

    // Polled while it moves, as the channel panel's read is.
    expect(state.progress).toHaveBeenCalledWith("moving", {
      active: true,
      enabled: true,
    });
    expect(screen.getByText("Now importing").textContent).toBe(
      "Now importing #rush · 240 messages",
    );
    const tiles = within(
      screen.getByRole("list", { name: "Progress by Discord category" }),
    ).getAllByRole("listitem");
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "No category1 of 2 done",
      "Notifications633 of 633 done",
      "Committees8 of 39 done · 1 failed",
    ]);
    // The finished category reads as done; the others don't.
    expect(tiles[1]!.querySelector("[data-finished]")).not.toBeNull();
    expect(tiles[2]!.querySelector("[data-finished]")).toBeNull();
  });

  it("reads no per-category progress for an upload, and shows no percent without counts", () => {
    running({
      source: "upload",
      channels_total: null,
      total_messages: null,
    } as unknown as Partial<Row>);
    expect(state.progress).toHaveBeenCalledWith("moving", {
      active: true,
      enabled: false,
    });
  });

  it("shows no percent for a bot import whose channel counts haven't come", () => {
    running({ channels_total: null, channels_done: null });
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("ImportDeleting", () => {
  const large = {
    ...row("big", "purging", "Tau Nu Discord"),
    imported_messages: 145574,
  } as Row;

  it("counts a deleting import's messages down from the API's count", () => {
    render(<ImportDeleting row={{ ...large, purged_messages: 5874 } as Row} />);
    expect(
      screen.getByRole("heading", { name: "Deleting the import" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Deleting: ${n(139700)} of ${n(145574)} messages left`),
    ).toBeInTheDocument();
    expect(screen.getByText("4%")).toBeInTheDocument();
  });

  it("says when a deletion paused on a temporary problem, in place of the count (#1692)", () => {
    const note =
      "Deleting hit a temporary problem and paused. Try 3 of 5 starts in about 4 minutes.";
    render(
      <ImportDeleting
        row={{ ...large, purged_messages: 5874, error: note } as Row}
      />,
    );
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.queryByText(/messages left/)).toBeNull();
  });

  it("says what it is still doing once the messages are gone", () => {
    render(
      <ImportDeleting row={{ ...large, purged_messages: 145574 } as Row} />,
    );
    expect(
      screen.getByText(
        "Messages deleted. Finishing with its channels and archive files.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/%$/)).toBeNull();
  });
});

describe("ImportFinished", () => {
  // Staging's import, 2026-09-30.
  const done = {
    ...row("big", "completed", "Tau Nu Discord"),
    imported_messages: 145574,
    attachments_imported: 11612,
    channels_total: 1146,
    channels_done: 1146,
    completed_at: "2026-09-30T20:12:00Z",
    warnings: [
      '"IMG_2231.heic" is a file type Frapp doesn\'t store (application/octet-stream) and was not imported. The message it belongs to was.',
      '"scan" has no file type Frapp could tell, so it was not imported. The message it belongs to was.',
      'Storage couldn\'t take "flyer.pdf", so it was not imported. The message it belongs to was.',
    ],
  } as Row;

  const finished = (
    over: Partial<Row> = {},
    extra: Partial<Parameters<typeof ImportFinished>[0]> = {},
  ) =>
    render(
      <ImportFinished
        row={{ ...done, ...over } as Row}
        onDelete={vi.fn()}
        deleting={false}
        onResume={vi.fn()}
        resuming={false}
        channels={<div data-testid="channels" />}
        {...extra}
      />,
    );

  it("says what came over in the Import group's rows, and opens chat", () => {
    state.progress.mockReturnValue(read(undefined, true));
    finished();

    expect(
      screen.getByText("Your Discord history is in Frapp."),
    ).toBeInTheDocument();
    const group = within(screen.getByRole("list", { name: "Import" }));
    expect(group.getByText("Server")).toBeInTheDocument();
    expect(rowValue("Server")).toBe("Tau Nu Discord");
    expect(rowValue("Messages")).toBe(n(145574));
    expect(rowValue("Files")).toBe(n(11612));
    expect(rowValue("Channels and threads")).toBe(n(1146));
    expect(rowValue("Finished")).toMatch(/^September 30/);
    expect(screen.getByRole("link", { name: "Open chat" })).toHaveAttribute(
      "href",
      "/chat",
    );
    expect(screen.getByTestId("channels")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Removes the messages and files it brought in. The roles and read permissions it made stay.",
      ),
    ).toBeInTheDocument();
  });

  it("counts the channels and threads apart once the categories load", () => {
    state.progress.mockReturnValue(
      read({
        ...progress,
        categories: [
          {
            category: "Notifications",
            channels: 3,
            threads: 630,
            done: 633,
            failed: 0,
          },
          {
            category: "Other",
            channels: 75,
            threads: 438,
            done: 513,
            failed: 0,
          },
        ],
      }),
    );
    finished();

    // Read once, not polled: the import has stopped moving.
    expect(state.progress).toHaveBeenCalledWith("big", {
      active: false,
      enabled: true,
    });
    expect(rowValue("Channels and threads")).toBe(n(78 + 1068));
    expect(
      screen.getByText(`78 channels and ${n(1068)} threads`),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("list", { name: "Progress by Discord category" }),
    ).toBeNull();
  });

  it("keeps the combined count, with no split read, on an import stopped part-way", () => {
    finished({ status: "cancelled", channels_done: 300 } as Partial<Row>);
    expect(state.progress).toHaveBeenCalledWith("big", {
      active: false,
      enabled: false,
    });
    expect(rowValue("Channels and threads")).toBe("300");
    expect(screen.getByText("Done before it stopped")).toBeInTheDocument();
    expect(screen.getByText("The import was stopped.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume import" })).toBeNull();
  });

  it("counts what didn't come over in a row that opens its own page", () => {
    const onOpenIssues = vi.fn();
    finished({}, { onOpenIssues });
    const issues = screen.getByRole("button", { name: "Didn't come over" });
    expect(rowValue("Didn't come over")).toBe("3");
    fireEvent.click(issues);
    expect(onOpenIssues).toHaveBeenCalled();
    // The reasons themselves are on that page, not this one.
    expect(screen.queryByText("File types Frapp doesn't store")).toBeNull();
  });

  it("draws no issues row when everything came over", () => {
    finished({ warnings: [] } as Partial<Row>);
    expect(screen.queryByText("Didn't come over")).toBeNull();
  });

  it("holds Delete import while a delete is already in flight", () => {
    const onDelete = vi.fn();
    const { rerender } = finished({}, { onDelete });
    fireEvent.click(screen.getByRole("button", { name: "Delete import" }));
    expect(onDelete).toHaveBeenCalledTimes(1);

    rerender(
      <ImportFinished
        row={done}
        onDelete={onDelete}
        deleting
        onResume={vi.fn()}
        resuming={false}
        channels={null}
      />,
    );
    expect(screen.queryByRole("button", { name: "Delete import" })).toBeNull();
    expect(screen.getByText("Delete import")).toBeInTheDocument();
  });

  it("offers to resume an import that failed, counting the channels it got through", () => {
    const onResume = vi.fn();
    finished(
      {
        status: "failed",
        channels_done: 300,
        error: "Discord stopped answering.",
      } as Partial<Row>,
      { onResume },
    );
    expect(
      screen.getByText("The import stopped on an error."),
    ).toBeInTheDocument();
    expect(screen.getByText("Discord stopped answering.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Open chat" })).toBeNull();
    expect(rowValue("Channels and threads")).toBe("300");
    expect(screen.queryByText("Finished")).toBeNull();
    expect(
      screen.getByText(
        "It picks up where it stopped. Nothing already imported comes in twice.",
      ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Resume import" }));
    expect(onResume).toHaveBeenCalled();
  });

  it("holds Resume while a resume is in flight", () => {
    const onResume = vi.fn();
    finished({ status: "failed" } as Partial<Row>, {
      onResume,
      resuming: true,
    });
    fireEvent.click(screen.getByRole("button", { name: "Resume import" }));
    expect(onResume).not.toHaveBeenCalled();
  });

  // A failed purge leaves the import `failed` too; the import itself came
  // over, so it must not read as one that broke, nor offer to import again.
  it("calls a failed deletion a failed deletion, saying how many went", () => {
    finished({ status: "failed", purged_messages: 100000 } as Partial<Row>);
    expect(
      screen.getByText("The deletion stopped on an error."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resume import" })).toBeNull();
    expect(rowValue("Already deleted")).toBe("100,000");
    expect(
      screen.getByRole("button", { name: "Delete import" }),
    ).toBeInTheDocument();
  });

  it("calls any other stop the import stopping", () => {
    finished({ status: "something-else" } as unknown as Partial<Row>);
    expect(screen.getByText("The import stopped.")).toBeInTheDocument();
  });

  it("says when an import took only messages since a date (#2858)", () => {
    finished({ messages_after: "2024-06-01T12:00:00Z" } as Partial<Row>);
    expect(screen.getByText(/^Since June 1/)).toBeInTheDocument();
  });
});

describe("ImportIssues", () => {
  it("groups what didn't come over by reason, each folded until opened", () => {
    render(
      <ImportIssues
        row={
          {
            ...row("big", "completed", "Tau Nu"),
            warnings: [
              '"IMG_2231.heic" is a file type Frapp doesn\'t store (application/octet-stream) and was not imported. The message it belongs to was.',
              '"scan" has no file type Frapp could tell, so it was not imported. The message it belongs to was.',
              'Storage couldn\'t take "flyer.pdf", so it was not imported. The message it belongs to was.',
            ],
          } as Row
        }
      />,
    );
    const heic = screen.getByRole("button", {
      name: "File types Frapp doesn't store",
    });
    expect(
      screen.getByRole("button", {
        name: "Files with no type Frapp could tell",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Files storage couldn't take" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("IMG_2231.heic")).toBeNull();

    fireEvent.click(heic);
    expect(screen.getByText("IMG_2231.heic")).toBeInTheDocument();
    expect(screen.queryByText(/Only the last/)).toBeNull();

    fireEvent.click(heic);
    expect(screen.queryByText("IMG_2231.heic")).toBeNull();
  });

  it("says only the last ones are kept once the list is full", () => {
    render(
      <ImportIssues
        row={
          {
            ...row("big", "completed", "Tau Nu"),
            warnings: Array.from(
              { length: 50 },
              (_, index) =>
                `"f${index}.heic" is a file type Frapp doesn't store (x) and was not imported.`,
            ),
          } as Row
        }
      />,
    );
    expect(screen.getByText("Only the last 50 are kept.")).toBeInTheDocument();
  });

  it("says everything came over when nothing was warned", () => {
    render(<ImportIssues row={row("big", "completed", "Tau Nu")} />);
    expect(screen.getByText("Everything came over.")).toBeInTheDocument();
  });
});

describe("DiscordImportRowValue", () => {
  it("says nothing until the list loads", () => {
    const { container } = render(<DiscordImportRowValue />);
    expect(container).toBeEmptyDOMElement();
  });

  it("says the import's state once it has", () => {
    state.imports = [];
    render(<DiscordImportRowValue />);
    expect(screen.getByText("Not started")).toBeInTheDocument();
  });
});
