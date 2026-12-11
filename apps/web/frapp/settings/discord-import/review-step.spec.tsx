import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { StagedExport } from "@repo/hooks/discord-import/staged";
import { PREVIEW_ROWS } from "@repo/hooks/discord-import/sidebar-groups";
import { ReviewStep, type CutoffPreset } from "./review-step";
import { SidebarPreview } from "./sidebar-preview";

vi.mock("@repo/hooks", async () => {
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    useChannels: () => ({
      data: [
        { id: "ch-1", name: "general", type: "PUBLIC" },
        { id: "dm-1", name: "dm", type: "DM" },
      ],
    }),
  };
});

const channels = [
  { channelId: "1", channelName: "general", category: null },
  {
    channelId: "2",
    channelName: "cabinet",
    category: null,
    privateInDiscord: true,
  },
  { channelId: "3", channelName: "memes", category: null },
  { channelId: "4", channelName: "links", category: null },
  { channelId: "5", channelName: "vault", category: null, readable: false },
  { channelId: "6", channelName: "old-news", category: null },
  {
    channelId: "7",
    channelName: "exec",
    category: null,
    privateInDiscord: true,
  },
];
const roles = Array.from({ length: 30 }, (_, index) => ({
  roleId: `r${index}`,
  roleName: `Role ${index}`,
}));
const staged = {
  channels,
  roles,
  guildName: null,
  exportCount: 0,
  mediaCount: 0,
  resumedCount: 0,
} as StagedExport;

type Props = Parameters<typeof ReviewStep>[0];

function renderReview(props: Partial<Props> = {}) {
  return render(
    <ReviewStep
      staged={staged}
      serverName="Phi Gamma Delta"
      source="bot"
      channelChoices={{
        "1": { action: "use_existing", targetChannelId: "ch-1" },
        "2": {
          action: "create_new",
          newName: "cabinet",
          visibility: "discord",
        },
        "3": { action: "create_new", newName: "memes", visibility: "chapter" },
        "4": {
          action: "create_new",
          newName: "resources",
          visibility: "chapter",
        },
        "5": { action: "skip" },
        "6": { action: "skip" },
        // Private in Discord, opened to everyone: the one note that warns.
        "7": { action: "create_new", newName: "exec", visibility: "chapter" },
      }}
      roles={roles}
      roleChoices={Object.fromEntries(
        roles.map((role) => [
          role.roleId,
          { action: "new" as const, name: role.roleName },
        ]),
      )}
      readersOf={(channel) =>
        channel.channelId === "2"
          ? { roles: ["Cabinet (new)"], ignored: [] }
          : null
      }
      {...props}
    />,
  );
}

describe("ReviewStep in the new look: a summary you can scan", () => {
  it("leads with counts, folds the lists, and notes only what differs", () => {
    renderReview();
    expect(
      screen.getByText(
        /^Phi Gamma Delta, read by the Frapp bot\. It runs in the background/,
      ),
    ).toBeInTheDocument();

    // Importing is open, one row per channel, a note only where it differs.
    expect(
      screen.getByRole("button", { name: "Importing 5 channels" }),
    ).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("1 private · 1 merged")).toBeInTheDocument();
    expect(screen.getByText("into #general")).toBeInTheDocument();
    expect(screen.getByText("from #links")).toBeInTheDocument();
    expect(screen.getByText("whole chapter")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Private" })).toBeInTheDocument();

    // Skipped and roles are counts until opened.
    expect(screen.getByRole("button", { name: "Skipping 2" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByText("1 Frapp can’t read")).toBeInTheDocument();
    expect(screen.queryByText("#old-news")).toBeNull();
    expect(
      screen.getByRole("button", { name: "1 role can read private channels" }),
    ).toBeInTheDocument();
    const created = screen.getByRole("button", { name: "Creating 30 roles" });
    expect(
      screen.getByText("Deleting the import keeps them"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Role 0")).toBeNull();
    fireEvent.click(created);
    expect(screen.getByText("Role 0")).toBeInTheDocument();
    // A long list shows its first two dozen, and the rest on request.
    expect(screen.queryByText("Role 29")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Show all 30" }));
    expect(screen.getByText("Role 29")).toBeInTheDocument();
    expect(
      screen.getByText(
        /^Nobody is added to a role: do that in Settings → Roles afterwards/,
      ),
    ).toBeInTheDocument();
  });

  it("lists read-only channels and kept sidebar categories, when there are any", () => {
    renderReview({
      staged: {
        ...staged,
        channels: [
          {
            channelId: "n",
            channelName: "news",
            category: "Info",
            readOnlyInDiscord: true,
          },
        ],
      },
      channelChoices: {
        n: { action: "create_new", newName: "news", visibility: "chapter" },
      },
      sidebarGroups: ["Info"],
    });
    fireEvent.click(
      screen.getByRole("button", { name: "1 read-only channel" }),
    );
    expect(screen.getByText("#news")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "1 sidebar category" }));
    expect(screen.getByText("Info")).toBeInTheDocument();
  });

  it("counts an upload's files, and asks no cutoff", () => {
    renderReview({
      source: "upload",
      serverName: null,
      staged: { ...staged, exportCount: 2, mediaCount: 1 },
      onMessagesSinceChange: vi.fn(),
      onCutoffPresetChange: vi.fn(),
    });
    expect(
      screen.getByText(/^2 exports and 1 media file\./),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^How far back should we go\?/ }),
    ).toBeNull();
  });
});

describe("ReviewStep: the date cutoff (#2858)", () => {
  function renderCutoff(preset: CutoffPreset, props: Partial<Props> = {}) {
    const onCutoffPresetChange = vi.fn();
    const onMessagesSinceChange = vi.fn();
    renderReview({
      cutoffPreset: preset,
      onCutoffPresetChange,
      onMessagesSinceChange,
      ...props,
    });
    return { onCutoffPresetChange, onMessagesSinceChange };
  }

  it("imports all history by default, with no date, and names the server's month", () => {
    renderCutoff("all", { serverCreatedAt: new Date(2019, 2, 4) });
    expect(
      screen.getByRole("button", {
        name: "How far back should we go?, Everything",
      }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^Import messages from/ }),
    ).toBeNull();
    expect(
      screen.getByText(
        "Your server was made in March 2019. The server's whole history comes over.",
      ),
    ).toBeInTheDocument();
  });

  it("offers every preset, and hands the pick back", async () => {
    const user = userEvent.setup();
    const { onCutoffPresetChange } = renderCutoff("all");
    await user.click(
      screen.getByRole("button", { name: /^How far back should we go\?/ }),
    );
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual([
      "Everything",
      "Last 4 years",
      "Last 2 years",
      "Last year",
      "Pick a date",
    ]);
    await user.click(screen.getByRole("option", { name: "Last year" }));
    expect(onCutoffPresetChange).toHaveBeenCalledWith("1y");
  });

  it("says what a chosen day leaves out", () => {
    renderCutoff("1y", { messagesSince: "2024-06-01" });
    expect(
      screen.getByText("Messages before June 1, 2024 are left out."),
    ).toBeInTheDocument();
  });

  it("asks for a day on Pick a date, and says why one can't be used", () => {
    renderCutoff("date", {
      messagesSince: "",
      messagesSinceProblem: "Pick a date, or choose Everything.",
    });
    expect(
      screen.getByRole("button", {
        name: "Import messages from, e.g. January 1",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pick a date, or choose Everything."),
    ).toBeInTheDocument();
  });

  it("shows the chosen day, and a problem in its place", () => {
    const nextYear = new Date().getFullYear() + 1;
    renderCutoff("date", {
      messagesSince: `${nextYear}-01-01`,
      messagesSinceProblem: "Pick a date in the past, or choose Everything.",
    });
    expect(
      screen.getByRole("button", {
        name: /^Import messages from, .*January 1/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Pick a date in the past, or choose Everything."),
    ).toHaveClass("fr:text-bad");
  });
});

describe("SidebarPreview in the new look", () => {
  it("draws nothing when the import makes no channel", () => {
    const { container } = render(<SidebarPreview sections={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("lists a section's first rows, then says how many more it holds", () => {
    const channels = Array.from({ length: PREVIEW_ROWS + 3 }, (_, index) => ({
      name: `channel-${index}`,
      locked: index === 0,
    }));
    render(
      <SidebarPreview
        sections={[
          { key: "group:rush", group: "Rush", existing: false, channels },
        ]}
      />,
    );
    expect(screen.getByText("What chat will look like")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Rush" }))
      .getAllByRole("listitem")
      .map((row) => row.textContent);
    expect(rows).toHaveLength(PREVIEW_ROWS + 1);
    // Marked as the sidebar marks a private channel, and said for a reader.
    expect(rows[0]).toBe("Private: channel-0");
    expect(rows[1]).toBe("channel-1");
    expect(rows.at(-1)).toBe("and 3 more");
  });

  it("heads the channels in no group as the sidebar does", () => {
    render(
      <SidebarPreview
        sections={[
          {
            key: "none",
            group: null,
            existing: false,
            channels: [{ name: "general", locked: false }],
          },
        ]}
      />,
    );
    expect(screen.getByRole("list", { name: "Channels" })).toBeInTheDocument();
  });
});
