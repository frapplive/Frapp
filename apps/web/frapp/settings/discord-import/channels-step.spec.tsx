import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  catalogStale: false,
  offline: false,
  channels: [
    { id: "ch-1", name: "general", type: "PUBLIC" },
    { id: "ch-dm", name: "Officers", type: "GROUP_DM" },
  ] as unknown[],
}));

vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@repo/hooks", async () => ({
  ...(await vi.importActual<object>("@repo/hooks")),
  useChannels: () => ({ data: state.channels }),
  useCategories: () => ({ data: [{ id: "g-1", name: "secret" }] }),
  usePermissionsCatalog: () => ({
    data: [
      { key: "CHAPTER_CONFIG_MANAGE", permission: "chapter-config:manage" },
      { key: "MEMBERS_VIEW", permission: "members:view" },
    ],
    isPending: false,
    isError: state.catalogStale,
  }),
  useRoles: () => ({
    data: [
      { id: "r-1", name: "President", permissions: ["*"] },
      { id: "r-2", name: "Treasurer", permissions: ["chapter-config:manage"] },
      { id: "r-3", name: "Cabinet", permissions: ["cabinet:read"] },
    ],
  }),
}));

import {
  defaultChoices,
  mappingIssues,
  type ChannelChoice,
} from "@repo/hooks/discord-import/mapping-issues";
import type { StagedChannel } from "@repo/hooks/discord-import/staged";
import { ChannelMappingStep } from "./channels-step";

type Props = Parameters<typeof ChannelMappingStep>[0];

const CHANNELS: StagedChannel[] = [
  {
    channelId: "1",
    channelName: "announcements",
    category: "General",
    readable: true,
    privateInDiscord: false,
  },
  {
    channelId: "2",
    channelName: "memes",
    category: "General",
    readable: true,
    privateInDiscord: false,
  },
  {
    channelId: "3",
    channelName: "cabinet",
    category: "Exec",
    readable: true,
    privateInDiscord: true,
  },
  {
    channelId: "4",
    channelName: "jboard",
    category: "Exec",
    readable: false,
    privateInDiscord: true,
  },
];

function renderStep(overrides: Partial<Props> = {}) {
  const onChange = vi.fn();
  const onRescan = vi.fn();
  const channels = overrides.channels ?? CHANNELS;
  const choices = overrides.choices ?? defaultChoices(channels);
  const view = render(
    <ChannelMappingStep
      channels={channels}
      choices={choices}
      onChange={onChange}
      issues={mappingIssues(channels, choices, ["general"])}
      knowsPrivacy
      onRescan={onRescan}
      {...overrides}
    />,
  );
  return { onChange, onRescan, ...view };
}

/** A stateful step, as the wizard holds it. */
function Harness({
  channels = CHANNELS,
  onChange,
  knowsPrivacy = true,
}: {
  channels?: StagedChannel[];
  onChange?: (next: Record<string, ChannelChoice>) => void;
  knowsPrivacy?: boolean;
}) {
  const [choices, setChoices] = useState(() => defaultChoices(channels));
  return (
    <ChannelMappingStep
      channels={channels}
      choices={choices}
      onChange={(next) => {
        onChange?.(next);
        setChoices(next);
      }}
      issues={mappingIssues(channels, choices, [])}
      knowsPrivacy={knowsPrivacy}
    />
  );
}

const picker = (label: string) =>
  screen.getByRole("button", { name: new RegExp(`^${label},`) });

async function choose(label: string, option: string) {
  await userEvent.click(picker(label));
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

const lastChange = (onChange: ReturnType<typeof vi.fn>) =>
  onChange.mock.calls.at(-1)![0] as Record<string, ChannelChoice>;

describe("ChannelMappingStep (new tree)", () => {
  it("says so when no channels were found", () => {
    renderStep({ channels: [], choices: {} });
    expect(screen.getByText(/No channels were found/)).toBeInTheDocument();
  });

  it("groups channels by Discord category, and opens only the one that needs something", () => {
    renderStep();
    expect(screen.getByRole("button", { name: "General" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    expect(screen.getByRole("button", { name: "Exec" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    // #cabinet was private and has no answer yet; General needs nothing.
    expect(
      screen.getByRole("button", { name: "#cabinet" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "#announcements" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "Needs attention" }),
    ).toBeInTheDocument();
  });

  it("says where each channel goes, and merges a public like-named one (#2856)", async () => {
    const channels: StagedChannel[] = [
      {
        channelId: "g",
        channelName: "general",
        category: null,
        readable: true,
        privateInDiscord: false,
      },
      {
        channelId: "r",
        channelName: "rush",
        category: null,
        readable: true,
        privateInDiscord: false,
      },
    ];
    renderStep({
      channels,
      choices: defaultChoices(channels, [
        { id: "ch-1", name: "general", type: "PUBLIC" },
      ]),
    });
    await userEvent.click(screen.getByRole("button", { name: "No category" }));
    expect(screen.getByText("Merges into #general")).toBeInTheDocument();
    expect(screen.getByText("New channel")).toBeInTheDocument();
  });

  it("lists what blocks Continue, and a line opens its channel's editor", async () => {
    renderStep();
    const panel = screen.getByRole("region", { name: "Needs attention" });
    expect(within(panel).getByText("1")).toBeInTheDocument();
    // Fold Exec first: it opened itself because it has an issue.
    await userEvent.click(screen.getByRole("button", { name: "Exec" }));
    expect(screen.queryByRole("button", { name: "#cabinet" })).toBeNull();
    await userEvent.click(
      within(panel).getByRole("button", {
        name: /#cabinet was private in Discord/,
      }),
    );
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    expect(within(dialog).getByText("Private in Discord")).toBeInTheDocument();
    // Its category opened again behind the dialog.
    expect(
      screen.getByRole("button", { name: "#cabinet", hidden: true }),
    ).toBeInTheDocument();
  });

  it("keeps a category that opened itself open once its last issue is fixed", () => {
    const unresolved = defaultChoices(CHANNELS);
    const props = { channels: CHANNELS, onChange: vi.fn(), knowsPrivacy: true };
    const { rerender } = render(
      <ChannelMappingStep
        {...props}
        choices={unresolved}
        issues={mappingIssues(CHANNELS, unresolved, [])}
      />,
    );
    expect(
      screen.getByRole("button", { name: "#cabinet" }),
    ).toBeInTheDocument();
    const resolved = {
      ...unresolved,
      "3": { ...unresolved["3"]!, visibility: "chapter" as const },
    };
    rerender(
      <ChannelMappingStep
        {...props}
        choices={resolved}
        issues={mappingIssues(CHANNELS, resolved, [])}
      />,
    );
    expect(
      screen.getByRole("button", { name: "#cabinet" }),
    ).toBeInTheDocument();
  });

  it("folds the categories a bulk answer settles, so an answered export isn't left open", async () => {
    const exported = CHANNELS.filter((c) => c.readable !== false).map(
      ({ channelId, channelName, category }) => ({
        channelId,
        channelName,
        category,
      }),
    );
    render(<Harness channels={exported} knowsPrivacy={false} />);
    expect(
      screen.getByText(/An export doesn.t say which channels were private/),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "#announcements" }),
    ).toBeInTheDocument();
    await choose("Who can read every new channel", "Whole chapter");
    expect(screen.getByText("Nothing needs attention.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "#announcements" })).toBeNull();
  });

  it("sets who can read every new channel at once, from Mixed", async () => {
    const { onChange } = renderStep();
    expect(picker("Who can read every new channel")).toHaveTextContent("Mixed");
    await choose("Who can read every new channel", "Whole chapter");
    const next = lastChange(onChange);
    expect(next["3"]).toMatchObject({
      action: "create_new",
      visibility: "chapter",
    });
    expect(next["4"]).toEqual({ action: "skip" });
    expect(mappingIssues(CHANNELS, next, [])).toEqual([]);
  });

  it("reads Same as Discord on the defaults, and Mixed once one channel differs", () => {
    const known = CHANNELS.map((channel) =>
      channel.channelId === "3"
        ? { ...channel, readerRoleIds: ["r-exec"] }
        : channel,
    );
    const readersOf = (channel: { channelId: string }) =>
      channel.channelId === "3" ? { roles: ["Cabinet"], ignored: [] } : null;
    const choices = defaultChoices(known);
    choices["3"] = { ...choices["3"]!, visibility: "discord" };
    const props = {
      channels: known,
      onChange: vi.fn(),
      knowsPrivacy: true,
      readersOf,
    };
    const { rerender } = render(
      <ChannelMappingStep
        {...props}
        choices={choices}
        issues={mappingIssues(known, choices, [], readersOf)}
      />,
    );
    expect(picker("Who can read every new channel")).toHaveTextContent(
      "Same as Discord",
    );
    const restricted = {
      ...choices,
      "1": {
        ...choices["1"]!,
        visibility: "restricted" as const,
        requiredPermissions: ["members:view"],
      },
    };
    rerender(
      <ChannelMappingStep
        {...props}
        choices={restricted}
        issues={mappingIssues(known, restricted, [], readersOf)}
      />,
    );
    expect(picker("Who can read every new channel")).toHaveTextContent("Mixed");
  });

  it("names who Same as Discord reads, and who is left out", async () => {
    const known = CHANNELS.map((channel) =>
      channel.channelId === "3"
        ? { ...channel, readerRoleIds: ["r-exec"] }
        : channel,
    );
    const readersOf = (channel: { channelId: string }) =>
      channel.channelId === "3"
        ? { roles: ["Cabinet"], ignored: ["Alumni"] }
        : null;
    const choices = defaultChoices(known);
    choices["3"] = { ...choices["3"]!, visibility: "discord" };
    renderStep({
      channels: known,
      choices,
      readersOf,
      issues: mappingIssues(known, choices, [], readersOf),
    });
    await userEvent.click(screen.getByRole("button", { name: "Exec" }));
    await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    expect(dialog).toHaveTextContent(
      "Readable by Cabinet. Left out, because they are set to Skip: Alumni.",
    );
  });

  it("restricts every new channel in a category at once, and nothing outside it", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await choose("Who can read the new channels in Exec", "Restricted");
    expect(picker("Who can read the new channels in Exec")).toHaveTextContent(
      "Restricted",
    );
    const panel = screen
      .getByRole("heading", { name: "Restrict every new channel in Exec" })
      .closest("section")!;
    await userEvent.click(
      within(panel).getByLabelText(/Change chapter settings/),
    );
    const next = lastChange(onChange);
    expect(next["3"]).toMatchObject({
      visibility: "restricted",
      requiredPermissions: ["chapter-config:manage"],
    });
    expect(next["4"]).toEqual({ action: "skip" });
    expect(next["1"]!.visibility).toBe("chapter");
  });

  it("ticks a bulk permission only while every new channel in scope holds it", async () => {
    const restricted: Record<string, ChannelChoice> = {
      ...defaultChoices(CHANNELS),
      "3": {
        action: "create_new",
        newName: "cabinet",
        visibility: "restricted",
        requiredPermissions: ["chapter-config:manage"],
      },
    };
    const step = (choices: Record<string, ChannelChoice>) => (
      <ChannelMappingStep
        channels={CHANNELS}
        choices={choices}
        onChange={vi.fn()}
        issues={mappingIssues(CHANNELS, choices, [])}
        knowsPrivacy
      />
    );
    const { rerender } = render(step(restricted));
    await userEvent.click(
      screen.getByRole("button", {
        name: "Permissions for the new channels in Exec",
      }),
    );
    expect(screen.getByLabelText(/Change chapter settings/)).toBeChecked();
    rerender(
      step({
        ...restricted,
        "3": { ...restricted["3"]!, visibility: "chapter" },
      }),
    );
    expect(picker("Who can read the new channels in Exec")).toHaveTextContent(
      "Whole chapter",
    );
    expect(screen.queryByLabelText(/Change chapter settings/)).toBeNull();
  });

  it("keeps a channel's own permissions when the server picks Restricted", async () => {
    const base = defaultChoices(CHANNELS);
    const choices = {
      ...base,
      "1": {
        ...base["1"]!,
        visibility: "restricted" as const,
        requiredPermissions: ["billing:manage"],
      },
    };
    const { onChange } = renderStep({ choices });
    await choose("Who can read every new channel", "Restricted");
    const next = lastChange(onChange);
    expect(next["1"]!.requiredPermissions).toEqual(["billing:manage"]);
    for (const choice of Object.values(next)) {
      if (choice.action === "create_new") {
        expect(choice.visibility).toBe("restricted");
      }
    }
  });

  it("skips a whole category from its menu, and nothing outside it", async () => {
    const { onChange } = renderStep();
    await userEvent.click(
      screen.getByRole("button", { name: "More for General" }),
    );
    await userEvent.click(
      await screen.findByRole("menuitem", { name: "Skip all" }),
    );
    const next = lastChange(onChange);
    expect(next["1"]!.action).toBe("skip");
    expect(next["2"]!.action).toBe("skip");
    expect(next["3"]!.action).toBe("create_new");
  });

  it("never offers an unreadable channel for import, and says how to fix it", async () => {
    const { onChange, onRescan } = renderStep();
    await userEvent.click(
      screen.getByRole("button", { name: "Import all as new" }),
    );
    expect(lastChange(onChange)["4"]!.action).toBe("skip");
    const section = screen.getByRole("region", {
      name: "Frapp can't read these",
    });
    expect(section).toHaveTextContent("Frapp can't read these1");
    await userEvent.click(
      within(section).getByRole("button", { name: "Show which channels" }),
    );
    expect(within(section).getByText("#jboard")).toBeInTheDocument();
    await userEvent.click(
      within(section).getByRole("button", { name: "How to import them" }),
    );
    expect(section).toHaveTextContent("Then scan again.");
    await userEvent.click(
      within(section).getByRole("button", { name: "Scan again" }),
    );
    expect(onRescan).toHaveBeenCalledTimes(1);
  });

  it("offers no rescan on the upload path", () => {
    renderStep({ knowsPrivacy: false, onRescan: undefined });
    expect(screen.queryByRole("button", { name: "Scan again" })).toBeNull();
  });

  it("asks for the permissions of a restricted channel, naming who holds them", async () => {
    const choices: Record<string, ChannelChoice> = {
      ...defaultChoices(CHANNELS),
      "3": {
        action: "create_new",
        newName: "cabinet",
        visibility: "restricted",
        requiredPermissions: [],
      },
    };
    const { onChange } = renderStep({ choices });
    await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    expect(within(dialog).getByText("Treasurer")).toBeInTheDocument();
    // A role's custom permission is offered though the catalog lacks it.
    expect(within(dialog).getByText("Read cabinet")).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByLabelText(/Change chapter settings/),
    );
    expect(lastChange(onChange)["3"]!.requiredPermissions).toEqual([
      "chapter-config:manage",
    ]);
  });

  it("keeps the permission list through a failed catalog refresh", async () => {
    state.catalogStale = true;
    try {
      const choices: Record<string, ChannelChoice> = {
        ...defaultChoices(CHANNELS),
        "3": {
          action: "create_new",
          newName: "cabinet",
          visibility: "restricted",
          requiredPermissions: [],
        },
      };
      renderStep({ choices });
      await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
      const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
      expect(
        within(dialog).getByText("Change chapter settings"),
      ).toBeInTheDocument();
      expect(
        screen.queryByText(/Couldn.t load the permission list/),
      ).toBeNull();
    } finally {
      state.catalogStale = false;
    }
  });

  it("asks for a target when merging, never offering a DM (#2856)", async () => {
    const choices: Record<string, ChannelChoice> = {
      ...defaultChoices(CHANNELS),
      "3": { action: "use_existing" },
    };
    const { onChange } = renderStep({ choices });
    await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    await userEvent.click(within(dialog).getByLabelText(/Merge into/));
    expect(screen.queryByRole("option", { name: "#Officers" })).toBeNull();
    await userEvent.click(screen.getByRole("option", { name: "#general" }));
    expect(lastChange(onChange)["3"]).toMatchObject({
      action: "use_existing",
      targetChannelId: "ch-1",
    });
  });

  it("switches a channel between merge, new and skip, and renames a new one", async () => {
    const choices: Record<string, ChannelChoice> = {
      ...defaultChoices(CHANNELS),
      "3": { action: "use_existing" },
    };
    const { onChange } = renderStep({ choices });
    await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    const where = within(dialog).getByRole("radiogroup", {
      name: "Where #cabinet should go",
    });
    await userEvent.click(
      within(where).getByRole("radio", { name: "New channel" }),
    );
    expect(lastChange(onChange)["3"]).toMatchObject({
      action: "create_new",
      newName: "cabinet",
    });
    await userEvent.click(within(where).getByRole("radio", { name: "Skip" }));
    expect(lastChange(onChange)["3"]!.action).toBe("skip");
  });

  it("makes a channel read-only where Discord did, and says why (#3697)", async () => {
    const channels = CHANNELS.map((channel) =>
      channel.channelId === "3"
        ? { ...channel, readOnlyInDiscord: true }
        : channel,
    );
    const choices = defaultChoices(channels);
    const { onChange } = renderStep({ channels, choices });
    await userEvent.click(screen.getByRole("button", { name: "#cabinet" }));
    const dialog = await screen.findByRole("dialog", { name: "#cabinet" });
    const toggle = within(dialog).getByRole("switch", { name: "Read-only" });
    expect(toggle).toHaveAttribute("aria-checked", "true");
    expect(dialog).toHaveTextContent(
      "On because members couldn't talk here in Discord.",
    );
    await userEvent.click(toggle);
    expect(lastChange(onChange)["3"]!.readOnly).toBe(false);
  });

  it("asks once which channel to keep a like-named pair in, saying they land together", async () => {
    const pair: StagedChannel[] = [
      {
        channelId: "a",
        channelName: "chat",
        category: "One",
        readable: true,
        privateInDiscord: false,
      },
      {
        channelId: "b",
        channelName: "chat",
        category: "Two",
        readable: true,
        privateInDiscord: false,
      },
    ];
    renderStep({ channels: pair, choices: defaultChoices(pair) });
    await userEvent.click(screen.getByRole("button", { name: "One" }));
    await userEvent.click(screen.getByRole("button", { name: "#chat" }));
    const dialog = await screen.findByRole("dialog", { name: "#chat" });
    expect(dialog).toHaveTextContent(
      "2 Discord channels named #chat land in one new channel.",
    );
  });

  it("offers to keep categories, and each real category apart from channels in none", async () => {
    const named: StagedChannel[] = [
      {
        channelId: "a",
        channelName: "loose",
        category: null,
        readable: true,
        privateInDiscord: false,
      },
      {
        channelId: "b",
        channelName: "odd",
        category: "No category",
        readable: true,
        privateInDiscord: false,
      },
    ];
    const onSidebarGroups = vi.fn();
    renderStep({
      channels: named,
      choices: defaultChoices(named),
      sidebarGroups: { keep: true, dropped: new Set() },
      onSidebarGroups,
    });
    expect(
      screen.getByRole("switch", { name: "Keep Discord’s categories" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getAllByRole("checkbox", { name: /as a category/ }),
    ).toHaveLength(1);
    const keep = screen.getByRole("checkbox", {
      name: "Keep No category as a category",
    });
    expect(keep).toBeChecked();
    await userEvent.click(keep);
    const next = onSidebarGroups.mock.calls.at(-1)![0] as {
      dropped: Set<string>;
    };
    expect([...next.dropped]).toEqual(["No category"]);
    // The preview lists the new channels under the categories kept.
    expect(screen.getByRole("list", { name: "No category" })).toHaveTextContent(
      "odd",
    );
  });

  it("offers Try again on an issue about the whole mapping", async () => {
    const retry = vi.fn();
    renderStep({
      issues: [
        {
          channelId: null,
          message: "Couldn't load your Frapp channels.",
          retry,
        },
      ],
    });
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
  });
});
