import type { ComponentProps } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type GoogleStatus = {
  available: boolean;
  connected: boolean;
  status?: string;
  google_email?: string | null;
};

const state = vi.hoisted(() => ({
  google: undefined as GoogleStatus | undefined,
  googleFailed: false,
  discord: undefined as
    | { linked: boolean; available?: boolean; discord_username?: string }
    | undefined,
  connectGoogle: vi.fn(),
  disconnectGoogle: vi.fn(),
  connectDiscord: vi.fn(),
  unlinkDiscord: vi.fn(),
  reset: vi.fn(),
  toast: vi.fn(),
  readLink: vi.fn(),
  write: vi.fn(),
}));

vi.mock("@repo/ui/phone/copy", async () => {
  const { useCopyState } = await import("@repo/hooks/use-copy-state");
  return {
    useCopying: () =>
      useCopyState(async (value, target) => {
        await state.write(await value(), target);
      }, 2000),
  };
});
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("@repo/hooks", async () => {
  const words = await vi.importActual<
    typeof import("@repo/hooks/settings-user-pages")
  >("@repo/hooks/settings-user-pages");
  const linked = await vi.importActual<
    typeof import("@repo/hooks/linked-apps")
  >("@repo/hooks/linked-apps");
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  const feed = await vi.importActual<
    typeof import("@repo/hooks/use-calendar-feed")
  >("@repo/hooks/use-calendar-feed");
  return {
    ...words,
    ...linked,
    ...pages,
    calendarAppLinks: feed.calendarAppLinks,
    useChapterAccent: () => null,
    useCurrentChapter: () => ({ data: { name: "Northfield" } }),
    useCalendarFeedLink: () => ({
      data: undefined,
      isFetching: false,
      refetch: state.readLink,
    }),
    useResetCalendarFeedLink: () => ({
      mutateAsync: state.reset,
      isPending: false,
    }),
  };
});
vi.mock("@/lib/events/google-calendar-connect", () => ({
  useGoogleCalendarConnection: () => ({
    status: {
      data: state.google,
      isError: state.googleFailed,
      isFetching: false,
      refetch: vi.fn(),
    },
    connect: state.connectGoogle,
    confirmDisconnect: state.disconnectGoogle,
    connecting: false,
    disconnecting: false,
  }),
}));
const claude = vi.hoisted(() => ({
  link: {
    allowed: false,
    connected: undefined as boolean | undefined,
    addUrl: undefined as string | undefined,
    apps: {
      isLoading: false,
      isFetching: false,
      isError: false,
      isPaused: false,
      error: null as unknown,
      refetch: vi.fn(),
    },
    known: true,
  },
  disconnect: vi.fn(),
  open: vi.fn(),
  openUrl: vi.fn(async () => true),
}));
vi.mock("react-native", async () => {
  const { reactNativeStub } = await import("@/test/react-native-stub");
  return { ...reactNativeStub, Linking: { openURL: claude.openUrl } };
});
vi.mock("@repo/hooks/ai-connections", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useClaudeLink: () => ({ ...claude.link, read: claude.link.apps }),
  useClaudeQuestions: () => ["What's on my plate this week?"],
  useDisconnectAiApp: () => ({ isPending: false, mutate: claude.disconnect }),
}));
vi.mock("../shell/use-shell-nav", () => ({
  useShellNav: () => claude.open,
}));
/** What the screen gave the phone's bar and its own name's menu. */
const bar = vi.hoisted(
  () =>
    ({ main: null, more: undefined }) as {
      main: { onPress: () => void } | null;
      more: { onSelect: () => void }[] | undefined;
    },
);
vi.mock("../ui/screen", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../ui/screen")>();
  return {
    ...actual,
    Screen: (props: ComponentProps<typeof actual.Screen>) => {
      bar.main = (props.bar?.main ?? null) as typeof bar.main;
      bar.more = (
        props.header as { props?: { more?: typeof bar.more } } | undefined
      )?.props?.more;
      return <actual.Screen {...props} />;
    },
  };
});
const discordReturn = vi.hoisted(() => ({ path: "" }));
vi.mock("@/lib/settings/discord-link-connect", () => ({
  useDiscordLinkConnection: ({ returnPath }: { returnPath: string }) => {
    discordReturn.path = returnPath;
    return {
      link: {
        data: state.discord,
        isError: false,
        isFetching: false,
        refetch: vi.fn(),
      },
      connect: state.connectDiscord,
      confirmUnlink: state.unlinkDiscord,
      linking: false,
      busy: false,
    };
  },
}));
vi.mock("@repo/ui/phone/toast", async () => {
  const actual = await vi.importActual<typeof import("@repo/ui/phone/toast")>(
    "@repo/ui/phone/toast",
  );
  return {
    ...actual,
    toast: state.toast,
    errorToast: (said: object) => state.toast({ ...said, tone: "error" }),
  };
});

import { ClaudeScreen } from "@/frapp/settings/claude-screen";
import { LinkedAppsScreen } from "@/frapp/settings/linked-apps-screen";
import { CALENDAR_LINK_COPY } from "@repo/hooks/settings-user-pages";
import { FrappUi } from "@/frapp/ui/provider";
import { screenText } from "@/test/screen-text";

/** Settings › Linked apps on the phone (3F3, #7445; R15Settings). */
describe("the phone's Linked apps", () => {
  let tree: ReactTestRenderer | undefined;
  beforeEach(() => {
    vi.clearAllMocks();
    state.google = {
      available: true,
      connected: true,
      status: "active",
      google_email: "maya.kim@example.edu",
    };
    state.googleFailed = false;
    state.discord = { linked: false, available: true };
    claude.link.allowed = false;
    claude.link.connected = undefined;
    claude.link.apps.isError = false;
    claude.link.apps.isPaused = false;
    claude.link.known = true;
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <LinkedAppsScreen />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const pressables = () =>
    tree!.root.findAll((node) => (node.type as unknown) === "Pressable");
  const names = () =>
    pressables().map((node) => node.props.accessibilityLabel as string);
  const press = async (label: string) => {
    const node = pressables().find((each) => {
      const name = each.props.accessibilityLabel as string | undefined;
      return name === label || name?.startsWith(`${label}, `);
    });
    if (!node) throw new Error(`Nothing to press named "${label}"`);
    await act(async () =>
      node.props.onPress({ nativeEvent: { pageX: 0, pageY: 0 } }),
    );
  };

  it("draws the three rows in web's order under the chapter's name", async () => {
    await draw();
    const said = screenText(tree!);
    const order = [
      "Northfield",
      "Google Calendar",
      "Calendar apps",
      "Apple Calendar and others, by link",
      "Discord",
    ].map((word) => said.indexOf(word));
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("marks a connected app green with its account, and opens its sheet on a press", async () => {
    await draw();
    expect(screenText(tree!)).toContain("maya.kim@example.edu");
    expect(names()).toContain("Connected");
    expect(names()).not.toContain("Connect Google Calendar");
    await press("Google Calendar");
    expect(screenText(tree!)).toContain("Open Google Calendar");
    await press("Disconnect");
    expect(state.disconnectGoogle).toHaveBeenCalled();
  });

  it("marks an ended sign-in red with Reconnect", async () => {
    state.google = { ...state.google!, status: "needs_reconnect" };
    await draw();
    expect(screenText(tree!)).toContain("Sign-in ended");
    expect(names()).toContain("Expired");
    await press("Reconnect Google Calendar");
    expect(state.connectGoogle).toHaveBeenCalled();
  });

  it("offers Connect for an app never linked, with a grey mark", async () => {
    state.google = { available: true, connected: false };
    await draw();
    expect(names()).toContain("Not connected");
    await press("Connect Google Calendar");
    expect(state.connectGoogle).toHaveBeenCalled();
    await press("Connect Discord");
    expect(state.connectDiscord).toHaveBeenCalled();
  });

  it("hides an app the server doesn't offer", async () => {
    state.google = { available: false, connected: false };
    state.discord = { linked: false, available: false };
    await draw();
    const said = screenText(tree!);
    expect(said).not.toContain("Google Calendar");
    expect(said).not.toContain("Discord");
    expect(said).toContain("Calendar apps");
  });

  it("says a failed read, with a retry, never as not offered", async () => {
    state.google = undefined;
    state.googleFailed = true;
    await draw();
    expect(screenText(tree!)).toContain(
      "Couldn't load your Google Calendar connection",
    );
    expect(names()).toContain(
      "Try again: Couldn't load your Google Calendar connection",
    );
  });

  it("has Discord come back to this page, as Google does (#7555)", async () => {
    await draw();
    expect(discordReturn.path).toBe("settings-page?page=linked-apps");
  });

  it("offers Unlink for a linked Discord account", async () => {
    state.discord = {
      linked: true,
      available: true,
      discord_username: "maya#1",
    };
    await draw();
    expect(screenText(tree!)).toContain("maya#1");
    // Unlink is the row's own button: no one-item sheet (#7900).
    await press("Unlink Discord");
    expect(state.unlinkDiscord).toHaveBeenCalled();
  });

  it("says on Copy link itself that it copied, or couldn't (#8600)", async () => {
    state.readLink.mockResolvedValue({ data: { url: "https://x.test/c.ics" } });
    await draw();
    state.write.mockRejectedValueOnce(new Error("refused"));
    await press("Copy link");
    expect(state.write).toHaveBeenCalledWith(
      "https://x.test/c.ics",
      "Copy calendar link",
    );
    await press("Couldn't copy");
    expect(names()).toContain("Copied");
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("says a calendar link that won't load, and copies nothing (#8600)", async () => {
    state.readLink.mockResolvedValue({ data: undefined });
    await draw();
    await press("Copy link");
    expect(state.write).not.toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: CALENDAR_LINK_COPY.loadFailed }),
    );
    expect(names()).toContain("Copy link");
  });

  it("asks before making a new calendar link", async () => {
    state.reset.mockResolvedValue({});
    await draw();
    await press("More for Calendar apps");
    await press("Make a new link");
    expect(screenText(tree!)).toContain("Reset your calendar link?");
    expect(state.reset).not.toHaveBeenCalled();
    await press("Reset link");
    expect(state.reset).toHaveBeenCalled();
    expect(state.toast).toHaveBeenCalledWith({
      line: "Link reset. Subscribe again to keep your calendar.",
    });
  });

  it("has Claude only for whoever may connect one, opening its screen", async () => {
    await draw();
    expect(screenText(tree!)).not.toContain("Claude");
    act(() => tree!.unmount());
    claude.link.allowed = true;
    claude.link.connected = true;
    await draw();
    await press("Claude");
    expect(claude.open).toHaveBeenCalledWith(
      "/settings-page?page=linked-apps&view=claude",
    );
  });

  it("says a failed read of Claude, never 'Not connected'", async () => {
    claude.link.allowed = true;
    claude.link.apps.isError = true;
    await draw();
    await press("Try again: Couldn't load your Claude connection");
    expect(claude.link.apps.refetch).toHaveBeenCalled();
  });

  describe("Claude's own screen", () => {
    it.each([
      ["roles that can't connect one", { known: true }, "Your role can't"],
      ["roles not read yet", { known: false }, null],
      ["no network yet", { allowed: true, paused: true }, "You're offline."],
    ])("with %s", async (_, at: Record<string, boolean>, line) => {
      claude.link.allowed = at.allowed ?? false;
      claude.link.known = at.known ?? true;
      claude.link.apps.isPaused = at.paused ?? false;
      await drawScreen();
      const said = JSON.stringify(tree!.toJSON());
      if (line) expect(said).toContain(line);
      else expect(said).not.toMatch(/Your role can't|You're offline/);
    });

    const drawScreen = () =>
      act(async () => {
        tree = create(
          <FrappUi>
            <ClaudeScreen />
          </FrappUi>,
        );
      });
    const drawClaude = async (connected: boolean) => {
      claude.link.allowed = true;
      claude.link.connected = connected;
      claude.link.addUrl = "https://claude.ai/customize/connectors?x=1";
      await drawScreen();
    };

    it("shows what it could answer, and Connect goes to Claude", async () => {
      await drawClaude(false);
      expect(screenText(tree!)).toContain("Exec meeting");
      await act(async () => bar.main!.onPress());
      expect(claude.openUrl).toHaveBeenCalledWith(claude.link.addUrl);
    });

    it("offers what to ask once connected, and asks before it disconnects", async () => {
      await drawClaude(true);
      const said = screenText(tree!);
      expect(said).toContain("Northfield");
      expect(said).not.toContain("Exec meeting");
      expect(bar.main).toBeNull();
      await press("What's on my plate this week?");
      expect(claude.openUrl).toHaveBeenCalledWith(
        "https://claude.ai/new?q=What%27s+on+my+plate+this+week%3F",
      );
      await act(async () => bar.more!.at(-1)!.onSelect());
      expect(claude.disconnect).not.toHaveBeenCalled();
      await press("Disconnect");
      expect(claude.disconnect).toHaveBeenCalledWith(
        "claude",
        expect.anything(),
      );
    });
  });
});
