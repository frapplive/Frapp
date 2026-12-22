import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  search: "",
  rows: [] as unknown[] | undefined,
  isError: false,
  isPaused: false,
  offline: false,
  botUsable: true,
  refetch: vi.fn(),
  remove: vi.fn(),
  cancel: vi.fn(),
  clear: vi.fn(),
  start: vi.fn(),
  wizard: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock("@repo/hooks/discord-import/use-bot-usable", () => ({
  useBotUsable: () => state.botUsable,
}));
vi.mock("@repo/hooks", () => ({
  DISCORD_CONNECT_MESSAGES: {
    connected: { variant: "success", message: "Discord is connected." },
  },
  useDiscordImports: () => ({
    data: state.rows,
    isError: state.isError,
    isPaused: state.isPaused,
    error: new TypeError("Failed to fetch"),
    refetch: state.refetch,
  }),
  useDeleteDiscordImport: () => ({
    mutateAsync: state.remove,
    isPending: false,
  }),
  useCancelDiscordImport: () => ({
    mutateAsync: state.cancel,
    isPending: false,
  }),
  useClearDiscordImport: () => ({ mutateAsync: state.clear, isPending: false }),
  useStartDiscordImport: () => ({ mutateAsync: state.start, isPending: false }),
}));
// Each state and the wizard have their own specs.
vi.mock("./import-wizard", () => ({
  ImportWizard: (props: {
    initialSource: string | null;
    initialStep: string;
    handshake: string | null;
    onCancel: () => void;
  }) => {
    state.wizard(props);
    return (
      <div>
        <p>{`Wizard at ${props.initialStep}`}</p>
        <button type="button" onClick={props.onCancel}>
          Leave wizard
        </button>
      </div>
    );
  },
}));
vi.mock("./watch-panel", () => ({ ImportChannels: () => null }));
vi.mock("./states", () => ({
  ImportLanding: ({
    onPick,
    onDeleteUnfinished,
    onDismissDeleted,
  }: {
    onPick: (source: "bot" | "upload") => void;
    onDeleteUnfinished: () => void;
    onDismissDeleted: () => void;
  }) => (
    <div>
      <p>Landing</p>
      <button type="button" onClick={onDismissDeleted}>
        Dismiss deleted
      </button>
      <button type="button" onClick={() => onPick("upload")}>
        Upload an export
      </button>
      <button type="button" onClick={onDeleteUnfinished}>
        Delete draft
      </button>
    </div>
  ),
  ImportRunning: ({ onStop }: { onStop: () => void }) => (
    <button type="button" onClick={onStop}>
      Stop import
    </button>
  ),
  ImportDeleting: () => <p>Deleting</p>,
  ImportFinished: ({
    onDelete,
    onOpenIssues,
    onResume,
  }: {
    onDelete: () => void;
    onOpenIssues: () => void;
    onResume: () => void;
  }) => (
    <div>
      <p>Finished</p>
      <button type="button" onClick={onResume}>
        Resume
      </button>
      <button type="button" onClick={onDelete}>
        Delete import
      </button>
      <button type="button" onClick={onOpenIssues}>
        {"Didn't come over"}
      </button>
    </div>
  ),
  ImportIssues: () => <p>Issues list</p>,
}));

import {
  DiscordImportGate,
  DiscordImportView,
  useDiscordReturn,
} from "./discord-import-view";

/** The Chat page's part: what Discord's return left, read once, handed on. */
function Harness() {
  const discordReturn = useDiscordReturn();
  return <DiscordImportView discordReturn={discordReturn} />;
}

const finished = {
  id: "i1",
  source: "bot",
  status: "completed",
  guild_name: "Alpha Server",
  imported_messages: 120,
  attachments_imported: 0,
  purged_messages: 0,
  created_at: "2026-12-01T00:00:00Z",
  completed_at: "2026-12-02T00:00:00Z",
};

beforeEach(() => {
  state.search = "";
  state.rows = [];
  state.isError = false;
  state.isPaused = false;
  state.offline = false;
  state.botUsable = true;
  for (const fn of [
    state.refetch,
    state.remove,
    state.cancel,
    state.clear,
    state.start,
    state.wizard,
    toast,
  ]) {
    fn.mockReset();
  }
  state.remove.mockResolvedValue({});
  state.cancel.mockResolvedValue({});
  window.history.replaceState(null, "", "/settings/chapter/chat");
});

describe("Discord import's view (#7697)", () => {
  it("shows a skeleton while the import loads", () => {
    state.rows = undefined;
    render(<Harness />);
    expect(screen.getByLabelText("Loading the import")).toBeInTheDocument();
  });

  it("says it can't load offline", () => {
    state.rows = undefined;
    state.offline = true;
    render(<Harness />);
    expect(
      screen.getByText("Reconnect to load your chapter's Discord import."),
    ).toBeInTheDocument();
  });

  it("offers a retry when the first read fails", async () => {
    state.rows = undefined;
    state.isError = true;
    render(<Harness />);
    expect(screen.getByText("Couldn't load the import")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetch).toHaveBeenCalled();
  });

  it("keeps the last read on a failed refresh, and says so", () => {
    state.rows = [finished];
    state.isError = true;
    render(<Harness />);
    expect(screen.getByText("Finished")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Couldn't refresh the import. This is the last update that loaded.",
      ),
    ).toBeInTheDocument();
  });

  it("opens the wizard from the landing, past Choose how", async () => {
    render(<Harness />);
    await userEvent.click(screen.getByText("Upload an export"));
    expect(screen.getByText("Wizard at consent")).toBeInTheDocument();
    await userEvent.click(screen.getByText("Leave wizard"));
    expect(screen.getByText("Landing")).toBeInTheDocument();
  });

  it("reopens the connect step from Discord's return, with the handshake read once and taken off the address", () => {
    state.search = "wizard=bot&discord=pending&handshake=h1";
    window.history.replaceState(
      null,
      "",
      "/settings/chapter/chat?tab=chat&view=discord-import&wizard=bot&discord=pending&handshake=h1",
    );
    render(<Harness />);
    expect(screen.getByText("Wizard at connect")).toBeInTheDocument();
    expect(state.wizard).toHaveBeenLastCalledWith(
      expect.objectContaining({ handshake: "h1", initialSource: "bot" }),
    );
    expect(window.location.search).toBe("?tab=chat&view=discord-import");
    // `pending` isn't an outcome: the connect step says what happened.
    expect(toast).not.toHaveBeenCalled();
  });

  it("spends the resume when the wizard closes", async () => {
    state.search = "wizard=bot&handshake=h1";
    render(<Harness />);
    await userEvent.click(screen.getByText("Leave wizard"));
    await userEvent.click(screen.getByText("Upload an export"));
    expect(state.wizard).toHaveBeenLastCalledWith(
      expect.objectContaining({ handshake: null, initialStep: "consent" }),
    );
  });

  it("says a connect's outcome by its code, once", () => {
    state.search = "discord=connected";
    window.history.replaceState(null, "", "/x?discord=connected");
    const { rerender } = render(<Harness />);
    rerender(<Harness />);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Discord is connected." }),
    );
  });

  it("never shows a code it doesn't know", () => {
    state.search = "discord=<script>";
    window.history.replaceState(null, "", "/x?discord=%3Cscript%3E");
    render(<Harness />);
    expect(toast).not.toHaveBeenCalled();
    expect(window.location.search).toBe("");
  });

  it("asks before deleting, naming what goes, then deletes", async () => {
    state.rows = [finished];
    render(<Harness />);
    await userEvent.click(screen.getByText("Delete import"));
    expect(
      screen.getByText("Delete the import from Alpha Server?"),
    ).toBeInTheDocument();
    expect(state.remove).not.toHaveBeenCalled();
    const buttons = screen.getAllByRole("button", { name: "Delete import" });
    await userEvent.click(buttons[buttons.length - 1]!);
    expect(state.remove).toHaveBeenCalledWith({ id: "i1" });
    expect(toast).toHaveBeenCalledWith({
      line: "Deleting the import. This page shows how far along it is.",
    });
  });

  it("deletes nothing when the question is cancelled", async () => {
    state.rows = [finished];
    render(<Harness />);
    await userEvent.click(screen.getByText("Delete import"));
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(state.remove).not.toHaveBeenCalled();
  });

  it("stops a running import, and says so", async () => {
    state.rows = [{ ...finished, status: "running", completed_at: null }];
    render(<Harness />);
    await userEvent.click(screen.getByText("Stop import"));
    expect(state.cancel).toHaveBeenCalledWith({ id: "i1" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Stopping the import." }),
    );
  });

  it("resumes a failed import where it stopped", async () => {
    state.rows = [{ ...finished, status: "failed" }];
    state.start.mockResolvedValue({});
    render(<Harness />);
    await userEvent.click(screen.getByText("Resume"));
    expect(state.start).toHaveBeenCalledWith({ id: "i1" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: "Resuming the import." }),
    );
  });

  it("dismisses the last deleted import", async () => {
    state.rows = [{ ...finished, status: "purged" }];
    state.clear.mockResolvedValue({});
    render(<Harness />);
    await userEvent.click(screen.getByText("Dismiss deleted"));
    expect(state.clear).toHaveBeenCalledWith({ id: "i1" });
  });

  it("asks before deleting an unfinished draft", async () => {
    state.rows = [
      {
        ...finished,
        status: "draft",
        imported_messages: 0,
        completed_at: null,
      },
    ];
    render(<Harness />);
    await userEvent.click(screen.getByText("Delete draft"));
    expect(state.remove).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("says why a stop failed, in the server's words", async () => {
    state.rows = [{ ...finished, status: "running", completed_at: null }];
    state.cancel.mockRejectedValue(new Error("network"));
    render(<Harness />);
    await act(async () => {
      await userEvent.click(screen.getByText("Stop import"));
    });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: expect.any(String),
      }),
    );
  });

  it("opens what didn't come over, and back to the import", async () => {
    state.rows = [finished];
    render(<Harness />);
    await userEvent.click(screen.getByText("Didn't come over"));
    expect(screen.getByText("Issues list")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Import" }));
    expect(screen.getByText("Finished")).toBeInTheDocument();
  });

  it("opens what didn't come over from its address, only for a finished import", () => {
    state.rows = [finished];
    state.search = "page=issues";
    render(<Harness />);
    expect(screen.getByText("Issues list")).toBeInTheDocument();
  });

  it("shows the import, not the issues, for an import still running", () => {
    state.rows = [{ ...finished, status: "running", completed_at: null }];
    state.search = "page=issues";
    render(<Harness />);
    expect(screen.queryByText("Issues list")).toBeNull();
    expect(screen.getByText("Stop import")).toBeInTheDocument();
  });

  it("keeps the handshake off the address even when the view never opens", () => {
    state.search = "wizard=bot&discord=pending&handshake=h1";
    window.history.replaceState(
      null,
      "",
      "/x?wizard=bot&discord=pending&handshake=h1",
    );
    function OnlyTheRead() {
      useDiscordReturn();
      return null;
    }
    render(<OnlyTheRead />);
    expect(window.location.search).toBe("");
  });
});

describe("Discord import's gate (#7697)", () => {
  it("says who to ask when the role can't import", () => {
    render(<DiscordImportGate reason="denied" />);
    expect(
      screen.getByText(
        "Your role can't import Discord history. Ask your chapter president for access.",
      ),
    ).toBeInTheDocument();
  });

  it("offers a retry offline, which isn't a refusal", async () => {
    const onRetry = vi.fn();
    render(<DiscordImportGate reason="offline" onRetry={onRetry} />);
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });
});
