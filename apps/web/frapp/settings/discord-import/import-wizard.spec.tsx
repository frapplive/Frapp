import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  botUsable: true,
  channels: [] as unknown[] | undefined,
  permissions: ["*"] as string[],
  create: vi.fn(),
  discover: vi.fn(),
  setChannelMapping: vi.fn(),
  setDiscovered: vi.fn(),
  setRoles: vi.fn(),
  start: vi.fn(),
  connect: vi.fn(),
  lastChoices: {} as Record<string, { action: string }>,
}));
const toast = vi.hoisted(() => vi.fn());

const mutation = (fn: ReturnType<typeof vi.fn>) => ({
  mutateAsync: fn,
  isPending: false,
});

vi.mock("../../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@repo/hooks/discord-import/use-bot-usable", () => ({
  useBotUsable: () => state.botUsable,
}));
vi.mock("@repo/hooks", () => ({
  useNow: () => Date.now(),
  useChannels: () => ({
    data: state.channels,
    isError: false,
    refetch: vi.fn(),
  }),
  useConfirmDiscordUploads: () => mutation(vi.fn()),
  useCreateDiscordImport: () => mutation(state.create),
  useDiscordConnection: () => ({
    data: { connected: true, guild_name: "Alpha", guild_id: null },
  }),
  useDiscordImportFiles: () => ({ data: [] }),
  useDiscoverDiscordChannels: () => mutation(state.discover),
  useMyPermissions: () => ({
    data: state.permissions ? { permissions: state.permissions } : undefined,
    isError: false,
    refetch: vi.fn(),
  }),
  useRequestDiscordUploadUrls: () => mutation(vi.fn()),
  useRoles: () => ({ data: [], isError: false, refetch: vi.fn() }),
  useSetDiscordChannelMapping: () => mutation(state.setChannelMapping),
  useSetDiscordRoleMapping: () => mutation(state.setRoles),
  useSetDiscoveredChannelMapping: () => mutation(state.setDiscovered),
  useStartDiscordImport: () => mutation(state.start),
}));
// Each step has its own spec; here they only answer.
vi.mock("./source-step", () => ({
  SourceStep: ({ onChange }: { onChange: (next: string) => void }) => (
    <div>
      <button type="button" onClick={() => onChange("bot")}>
        Pick bot
      </button>
      <button type="button" onClick={() => onChange("upload")}>
        Pick upload
      </button>
    </div>
  ),
}));
vi.mock("./connect-step", () => ({
  ConnectStep: ({
    handshake,
    onHandshakeSpent,
    onConnected,
  }: {
    handshake: string | null;
    onHandshakeSpent: (spent: boolean) => void;
    onConnected: () => void;
  }) => {
    if (handshake) {
      state.connect(handshake);
      onHandshakeSpent(true);
    }
    return (
      <button type="button" onClick={onConnected}>
        Connected
      </button>
    );
  },
}));
vi.mock("./consent-step", () => ({
  ConsentStep: ({ onChange }: { onChange: (next: boolean) => void }) => (
    <button type="button" onClick={() => onChange(true)}>
      I posted it
    </button>
  ),
}));
vi.mock("./upload-step", () => ({
  UploadStep: ({
    onStaged,
  }: {
    onStaged: (staged: Record<string, unknown>) => void;
  }) => (
    <>
      <button
        type="button"
        onClick={() =>
          onStaged({
            guildName: "Alpha",
            channels: [],
            roles: [],
            exportCount: 1,
            mediaCount: 0,
            resumedCount: 0,
            pendingUploads: 2,
          })
        }
      >
        Upload with failures
      </button>
      <button
        type="button"
        onClick={() =>
          onStaged({
            guildName: "Alpha",
            channels: [
              { channelId: "d1", channelName: "general", category: null },
            ],
            roles: [],
            exportCount: 1,
            mediaCount: 0,
            resumedCount: 0,
            pendingUploads: 0,
          })
        }
      >
        Uploaded
      </button>
    </>
  ),
}));
vi.mock("./channels-step", () => ({
  ChannelMappingStep: ({
    onChange,
    choices,
  }: {
    onChange: (next: Record<string, unknown>) => void;
    choices: Record<string, { action: string }>;
  }) => (
    (state.lastChoices = choices),
    (
      <button
        type="button"
        onClick={() =>
          onChange({
            d1: {
              action: "create_new",
              newName: "general",
              visibility: "everyone",
            },
          })
        }
      >
        Import general
      </button>
    )
  ),
}));
vi.mock("./roles-step", () => ({
  RoleMappingStep: () => <p>Roles</p>,
}));
vi.mock("./review-step", () => ({
  ReviewStep: ({
    onMessagesSinceChange,
    onCutoffPresetChange,
  }: {
    onMessagesSinceChange: (next: string) => void;
    onCutoffPresetChange: (next: string) => void;
  }) => (
    <div>
      <p>Review</p>
      <button
        type="button"
        onClick={() => {
          onCutoffPresetChange("date");
          onMessagesSinceChange("2026-01-01");
        }}
      >
        Since January
      </button>
      <button type="button" onClick={() => onCutoffPresetChange("date")}>
        Pick a date
      </button>
    </div>
  ),
  discordCreatedAt: () => null,
  presetCutoff: (_preset: string, current: string) => current,
}));

import { ImportWizard, WIZARD_WAITS } from "./import-wizard";

function continueButton(name = "Continue") {
  return screen.getByRole("button", { name });
}

beforeEach(() => {
  state.botUsable = true;
  state.channels = [];
  state.permissions = ["*"];
  for (const fn of [
    state.create,
    state.discover,
    state.setChannelMapping,
    state.setDiscovered,
    state.setRoles,
    state.start,
    state.connect,
    toast,
  ]) {
    fn.mockReset();
  }
  state.create.mockResolvedValue({ id: "i1" });
  state.discover.mockResolvedValue({ channels: [], roles: [], warnings: [] });
  state.setChannelMapping.mockResolvedValue({});
  state.setDiscovered.mockResolvedValue({});
  state.setRoles.mockResolvedValue({});
  state.start.mockResolvedValue({});
});

describe("the Discord import wizard (#7697)", () => {
  it("names the step and its place, and holds Continue until a way is picked", async () => {
    render(<ImportWizard onStarted={vi.fn()} onCancel={vi.fn()} />);
    expect(
      screen.getByRole("heading", { name: "Choose how" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Step 1 of 5")).toBeInTheDocument();
    expect(continueButton()).toHaveAccessibleDescription(WIZARD_WAITS.source);
    await userEvent.click(screen.getByText("Pick upload"));
    expect(continueButton()).not.toHaveAttribute("aria-disabled", "true");
  });

  it("holds the bot's Continue, and says why, once connecting is withdrawn", async () => {
    state.botUsable = false;
    render(<ImportWizard onStarted={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByText("Pick bot"));
    expect(continueButton()).toHaveAccessibleDescription(
      WIZARD_WAITS.botUnavailable,
    );
  });

  it("cancels from the first step and goes back from any other", async () => {
    const onCancel = vi.fn();
    render(<ImportWizard onStarted={vi.fn()} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    await userEvent.click(screen.getByText("Pick upload"));
    await userEvent.click(continueButton());
    expect(screen.getByText("Step 2 of 5")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByText("Step 1 of 5")).toBeInTheDocument();
  });

  it("walks an upload end to end: consent creates the import once, the mapping is saved, the import starts", async () => {
    const onStarted = vi.fn();
    render(<ImportWizard onStarted={onStarted} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByText("Pick upload"));
    await userEvent.click(continueButton());

    expect(continueButton()).toHaveAccessibleDescription(WIZARD_WAITS.consent);
    await userEvent.click(screen.getByText("I posted it"));
    await userEvent.click(continueButton());
    expect(state.create).toHaveBeenCalledWith({
      consent_acknowledged: true,
      source: "upload",
    });

    expect(continueButton()).toHaveAccessibleDescription(WIZARD_WAITS.upload);
    await userEvent.click(screen.getByText("Uploaded"));
    await userEvent.click(continueButton());

    expect(
      screen.getByRole("heading", { name: "Map the channels" }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByText("Import general"));
    await waitFor(() =>
      expect(continueButton()).not.toHaveAttribute("aria-disabled", "true"),
    );
    await userEvent.click(continueButton());
    expect(state.setChannelMapping).toHaveBeenCalledWith({
      id: "i1",
      channels: [
        expect.objectContaining({
          discord_channel_id: "d1",
          mapping_action: "create_new",
          new_channel_name: "general",
        }),
      ],
    });

    expect(screen.getByText("Review")).toBeInTheDocument();
    await userEvent.click(continueButton("Start import"));
    expect(state.start).toHaveBeenCalledWith({ id: "i1" });
    expect(onStarted).toHaveBeenCalledWith("i1");
  });

  it("holds the channels' Continue until the existing channels have loaded", async () => {
    state.channels = undefined;
    render(<ImportWizard onStarted={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByText("Pick upload"));
    await userEvent.click(continueButton());
    await userEvent.click(screen.getByText("I posted it"));
    await userEvent.click(continueButton());
    await userEvent.click(screen.getByText("Uploaded"));
    await userEvent.click(continueButton());
    await userEvent.click(screen.getByText("Import general"));
    expect(continueButton()).toHaveAccessibleDescription(
      "Checking channel names",
    );
  });

  it("reuses the import it created when the scan fails and is retried", async () => {
    state.discover.mockRejectedValueOnce(new Error("slow"));
    render(
      <ImportWizard
        onStarted={vi.fn()}
        onCancel={vi.fn()}
        initialSource="bot"
        initialStep="consent"
      />,
    );
    await userEvent.click(screen.getByText("I posted it"));
    await userEvent.click(continueButton());
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: expect.any(String) }),
    );
    await userEvent.click(continueButton());
    expect(state.create).toHaveBeenCalledTimes(1);
    expect(state.discover).toHaveBeenCalledTimes(2);
    expect(screen.getByText("Roles")).toBeInTheDocument();
  });

  it("spends the handshake once, and not again after Back and Continue", async () => {
    render(
      <ImportWizard
        onStarted={vi.fn()}
        onCancel={vi.fn()}
        initialSource="bot"
        initialStep="connect"
        handshake="h1"
      />,
    );
    expect(state.connect).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await userEvent.click(continueButton());
    expect(state.connect).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Connected")).toBeInTheDocument();
  });

  describe("the bot's path", () => {
    const scanned = {
      channels: [
        {
          discord_channel_id: "d1",
          discord_channel_name: "general",
          discord_category: null,
          parent_discord_channel_id: null,
          readable: true,
          private_in_discord: false,
        },
      ],
      roles: [{ discord_role_id: "r1", discord_role_name: "Rush Chair" }],
      warnings: [],
    };

    async function toChannels() {
      state.discover.mockResolvedValue(scanned);
      const view = render(
        <ImportWizard
          onStarted={vi.fn()}
          onCancel={vi.fn()}
          initialSource="bot"
          initialStep="consent"
        />,
      );
      await userEvent.click(screen.getByText("I posted it"));
      await userEvent.click(continueButton());
      expect(screen.getByText("Roles")).toBeInTheDocument();
      await userEvent.click(continueButton());
      expect(state.setRoles).toHaveBeenCalledTimes(1);
      return view;
    }

    it("saves the roles, then again with the channels through the discovered route", async () => {
      await toChannels();
      await userEvent.click(screen.getByText("Import general"));
      await userEvent.click(continueButton());
      expect(state.setRoles).toHaveBeenCalledTimes(2);
      expect(state.setRoles).toHaveBeenLastCalledWith({
        id: "i1",
        roles: [
          expect.objectContaining({
            discord_role_id: "r1",
            discord_role_name: "Rush Chair",
          }),
        ],
      });
      expect(state.setDiscovered).toHaveBeenCalledWith({
        id: "i1",
        channels: [expect.objectContaining({ discord_channel_id: "d1" })],
      });
      expect(state.setChannelMapping).not.toHaveBeenCalled();
    });

    it("sends the date cutoff, and holds Start while a picked date is missing", async () => {
      await toChannels();
      await userEvent.click(screen.getByText("Import general"));
      await userEvent.click(continueButton());
      await userEvent.click(screen.getByText("Pick a date"));
      expect(continueButton("Start import")).toHaveAccessibleDescription(
        "Date needed",
      );
      await userEvent.click(screen.getByText("Since January"));
      await userEvent.click(continueButton("Start import"));
      expect(state.start).toHaveBeenCalledWith({
        id: "i1",
        messagesAfter: expect.stringMatching(/^202[56]-/),
      });
    });

    it("merges into a chapter channel of the same name once the channels load after the scan", async () => {
      state.channels = undefined;
      const view = await toChannels();
      expect(state.lastChoices.d1?.action).toBe("create_new");
      state.channels = [
        {
          id: "c1",
          name: "general",
          type: "PUBLIC",
          archived_at: null,
          is_audit_log: false,
        },
      ];
      view.rerender(
        <ImportWizard
          onStarted={vi.fn()}
          onCancel={vi.fn()}
          initialSource="bot"
          initialStep="consent"
        />,
      );
      await waitFor(() =>
        expect(state.lastChoices.d1?.action).toBe("use_existing"),
      );
    });

    it("holds the roles' Continue while the roles are still loading", async () => {
      state.permissions = undefined as unknown as string[];
      state.discover.mockResolvedValue(scanned);
      render(
        <ImportWizard
          onStarted={vi.fn()}
          onCancel={vi.fn()}
          initialSource="bot"
          initialStep="consent"
        />,
      );
      await userEvent.click(screen.getByText("I posted it"));
      await userEvent.click(continueButton());
      expect(continueButton()).toHaveAccessibleDescription(WIZARD_WAITS.roles);
    });
  });

  it("tells a failed upload to pick the folder again, not to wait", async () => {
    render(<ImportWizard onStarted={vi.fn()} onCancel={vi.fn()} />);
    await userEvent.click(screen.getByText("Pick upload"));
    await userEvent.click(continueButton());
    await userEvent.click(screen.getByText("I posted it"));
    await userEvent.click(continueButton());
    await userEvent.click(screen.getByText("Upload with failures"));
    expect(continueButton()).toHaveAccessibleDescription(
      WIZARD_WAITS.uploadFailed,
    );
  });
});
