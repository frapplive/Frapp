import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/** See every channel (#2857), ported from `discord-import-page.spec.tsx`. */

const state = vi.hoisted(() => ({
  offline: false,
  progress: vi.fn(),
}));

vi.mock("@repo/hooks", () => ({
  useDiscordImportProgress: (id: string, options: { active: boolean }) =>
    state.progress(id, options),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));

import { ImportChannels, ImportWatchPanel } from "./watch-panel";

const progress = {
  counts: { pending: 12, running: 1, completed: 3, failed: 1, skipped: 0 },
  categories: [],
  running: [
    {
      discord_channel_id: "c-rush",
      discord_channel_name: "rush",
      imported_count: 240,
      error: null,
      target_channel_id: "frapp-rush",
    },
  ],
  recent: [
    {
      discord_channel_id: "c-general",
      discord_channel_name: "general",
      imported_count: 1,
      error: null,
      target_channel_id: "frapp-general",
    },
  ],
  failed: [
    {
      discord_channel_id: "c-exec",
      discord_channel_name: "exec",
      imported_count: 0,
      error: "Discord refused the bot (Missing Access).",
      target_channel_id: null,
    },
  ],
};

const read = (over: object = {}) => ({
  data: progress,
  isPending: false,
  isPaused: false,
  isError: false,
  refetch: vi.fn(),
  ...over,
});

const row = (source: string) =>
  ({ id: "moving", source }) as Parameters<typeof ImportChannels>[0]["row"];

beforeEach(() => {
  vi.clearAllMocks();
  state.offline = false;
  state.progress.mockReturnValue(read());
});

describe("ImportChannels", () => {
  it("opens every channel live, with links into chat, and closes again", () => {
    render(<ImportChannels row={row("bot")} moving />);
    expect(state.progress).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "See every channel" }));
    expect(state.progress).toHaveBeenCalledWith("moving", { active: true });
    expect(
      screen.getByText(
        "Channels and threads: 3 done · 1 importing · 12 waiting · 1 failed",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Importing now")).toBeInTheDocument();
    expect(screen.getByText("240 messages so far")).toBeInTheDocument();
    expect(screen.getByText("Finished last")).toBeInTheDocument();
    expect(
      screen.getByText("Discord refused the bot (Missing Access)."),
    ).toBeInTheDocument();
    expect(
      screen
        .getAllByRole("link", { name: /Open in chat/ })
        .map((link) => link.getAttribute("href")),
    ).toEqual(["/chat?channel=frapp-rush", "/chat?channel=frapp-general"]);
    expect(
      screen.getByText(/Imported messages don’t appear live in chat/),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hide channels" }));
    expect(screen.queryByText("Importing now")).toBeNull();
  });

  it("has no channel panel for an upload, which records no channel order", () => {
    const { container } = render(<ImportChannels row={row("upload")} moving />);
    expect(container).toBeEmptyDOMElement();
  });

  it("reads the channels once rather than polling them once it stopped", () => {
    render(<ImportChannels row={row("bot")} moving={false} />);
    fireEvent.click(screen.getByRole("button", { name: "See every channel" }));
    expect(state.progress).toHaveBeenCalledWith("moving", { active: false });
    expect(screen.getByText("Stopped at")).toBeInTheDocument();
    expect(screen.getByText("240 messages")).toBeInTheDocument();
    expect(screen.getByText("Finished")).toBeInTheDocument();
  });
});

describe("ImportWatchPanel", () => {
  it("draws its loading shape", () => {
    state.progress.mockReturnValue(read({ data: undefined, isPending: true }));
    render(<ImportWatchPanel importId="moving" active />);
    expect(
      screen.getByRole("status", { name: "Loading the import’s channels…" }),
    ).toBeInTheDocument();
  });

  it("says when the channels could not be loaded, and retries", () => {
    const refetch = vi.fn();
    state.progress.mockReturnValue(
      read({ data: undefined, isError: true, refetch }),
    );
    render(<ImportWatchPanel importId="moving" active />);
    expect(
      screen.getByText("Couldn’t load the import’s channels"),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "The import itself is unaffected and keeps running. Try again in a moment.",
      ),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it.each([
    ["offline", { isError: true }, true],
    ["paused", { isPaused: true }, false],
  ])("says the channels are unavailable %s", (_, over, offline) => {
    state.offline = offline;
    state.progress.mockReturnValue(read({ data: undefined, ...over }));
    render(<ImportWatchPanel importId="moving" active />);
    expect(
      screen.getByText(/Channels unavailable offline\. Reconnect to see/),
    ).toBeInTheDocument();
  });

  it("keeps the last read and says it is not current when a refresh fails", () => {
    const refetch = vi.fn();
    state.progress.mockReturnValue(read({ isError: true, refetch }));
    render(<ImportWatchPanel importId="moving" active />);
    expect(
      screen.getByText(
        /Couldn’t refresh the channels\. This is the last update that loaded\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText("Importing now")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(refetch).toHaveBeenCalled();
  });

  it.each([
    [true, "Waiting for the first channel to start."],
    [false, "No channel was imported."],
  ])("says when nothing has started (active %s)", (active, line) => {
    state.progress.mockReturnValue(
      read({
        data: {
          counts: {
            pending: 12,
            running: 0,
            completed: 0,
            failed: 0,
            skipped: 2,
          },
          categories: [],
          running: [],
          recent: [],
          failed: [],
        },
      }),
    );
    render(<ImportWatchPanel importId="moving" active={active} />);
    expect(screen.getByText(line)).toBeInTheDocument();
    expect(
      screen.getByText(
        "Channels and threads: 0 done · 12 waiting · 2 gone from Discord",
      ),
    ).toBeInTheDocument();
  });

  it("says no reason was recorded for a failure without one", () => {
    state.progress.mockReturnValue(
      read({
        data: {
          ...progress,
          failed: [{ ...progress.failed[0], error: null }],
        },
      }),
    );
    render(<ImportWatchPanel importId="moving" active />);
    expect(screen.getByText("No reason was recorded.")).toBeInTheDocument();
  });
});
