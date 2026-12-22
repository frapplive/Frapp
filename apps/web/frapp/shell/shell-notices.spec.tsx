import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PRODUCTION_NATIVE_APP, type NativeApp } from "@repo/validation";

const MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15";

const state = vi.hoisted(() => ({
  push: vi.fn(),
  phone: null as "ios" | "android" | null,
  app: null as NativeApp | null,
  downloads: undefined as
    | Record<
        "windows" | "mac" | "linux",
        { version: string; file: string } | null
      >
    | undefined,
  settings: {
    isPending: false,
    data: { desktop_app_mac: false } as Record<string, boolean>,
  },
}));

const presidency = vi.hoisted(() => ({
  eligible: false,
  line: null as string | null,
  pending: false,
  claim: vi.fn(),
}));
// The claim's own rules (who is eligible, a failed read, the refusals'
// words) are `@repo/hooks/presidency-claim.spec.tsx`'s.
vi.mock("@repo/hooks/presidency-claim", () => ({
  usePresidencyClaim: () => ({
    needsPresident: presidency.line !== null,
    ...presidency,
  }),
}));
const toast = vi.hoisted(() => vi.fn());
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: state.push }) }));
vi.mock("@/lib/use-phone-platform", () => ({
  usePhonePlatform: () => state.phone,
  useNativeApp: () => state.app,
}));
vi.mock("@repo/hooks", () => ({
  useDesktopDownloads: () => ({ data: state.downloads }),
  useUserSettings: () => state.settings,
}));

const councilNotice = vi.hoisted(() => ({ due: false }));
// The council's own notice has its own spec (`../council/council-notice-bar.spec.tsx`).
vi.mock("../council/council-notice-bar", () => ({
  CouncilNoticeBar: () =>
    councilNotice.due ? <div role="note">Pending approval</div> : null,
}));

import { resetGetTheAppForTests } from "@/lib/get-the-app";
import { resetGetTheDesktopAppForTests } from "@/lib/desktop/get-the-desktop-app";
import { useChapterStore } from "@/lib/stores/chapter-store";
import { useRolePreviewStore } from "@/lib/stores/role-preview-store";
import { ShellNotices } from "./shell-notices";

function onComputer(userAgent: string) {
  vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(userAgent);
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    configurable: true,
    get: () => 0,
  });
}

beforeEach(() => {
  window.localStorage.clear();
  resetGetTheAppForTests();
  resetGetTheDesktopAppForTests();
  state.push.mockReset();
  state.phone = null;
  state.app = PRODUCTION_NATIVE_APP;
  state.downloads = {
    windows: null,
    mac: { version: "0.1.1", file: "Frapp-0.1.1-universal.dmg" },
    linux: null,
  };
  state.settings = { isPending: false, data: { desktop_app_mac: false } };
  presidency.eligible = false;
  presidency.line = null;
  presidency.claim.mockReset();
  councilNotice.due = false;
  toast.mockReset();
  useChapterStore.setState({ activeChapterId: "c1" });
  useRolePreviewStore.setState({ preview: null });
  vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.frapp.live");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

/** The new shell's notices (3H, #7693; boards P3HShellNotices, P3HGetTheApp). */
describe("ShellNotices", () => {
  it("draws nothing with no notice due", () => {
    onComputer(MAC);
    state.downloads = { windows: null, mac: null, linux: null };
    const { container } = render(<ShellNotices />);
    expect(container).toBeEmptyDOMElement();
  });

  it("carries a council's approval over every page (#8756)", () => {
    onComputer(MAC);
    councilNotice.due = true;
    render(<ShellNotices />);
    expect(screen.getByRole("note")).toHaveTextContent("Pending approval");
  });

  it("offers the desktop app in a computer's browser, and Download closes it", () => {
    onComputer(MAC);
    render(<ShellNotices />);
    const bar = screen.getByRole("region", { name: "Get the desktop app" });
    expect(bar.textContent).toContain(
      "See unread messages on your Dock and get notifications with the Frapp desktop app.",
    );
    const download = screen.getByRole("link", { name: "Download for Mac" });
    expect(download.getAttribute("href")).toBe(
      "https://api.frapp.live/v1/desktop/downloads/mac",
    );
    fireEvent.click(download);
    expect(
      screen.queryByRole("region", { name: "Get the desktop app" }),
    ).toBeNull();
  });

  it("offers Open in the desktop app, with Download beside it, to an account that has it", () => {
    onComputer(MAC);
    state.settings = { isPending: false, data: { desktop_app_mac: true } };
    render(<ShellNotices />);
    expect(
      screen.getByRole("link", { name: "Open in the desktop app" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Download" })).toBeInTheDocument();
  });

  it("closes the desktop notice for good in this browser", () => {
    onComputer(MAC);
    const first = render(<ShellNotices />);
    fireEvent.click(
      screen.getByRole("button", {
        name: "Dismiss the Get the desktop app suggestion",
      }),
    );
    first.unmount();
    render(<ShellNotices />);
    expect(
      screen.queryByRole("region", { name: "Get the desktop app" }),
    ).toBeNull();
  });

  it("names the role being previewed, and Exit preview goes back where it began", () => {
    onComputer(MAC);
    state.downloads = { windows: null, mac: null, linux: null };
    useRolePreviewStore.setState({
      preview: {
        chapterId: "c1",
        roleId: "r1",
        roleName: "Recruitment Chair",
        permissions: [],
        returnTo: "/settings?tab=roles&role=r1",
      },
    });
    render(<ShellNotices />);
    expect(
      screen.getByRole("region", { name: "Viewing as Recruitment Chair" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /dismiss/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Exit preview" }));
    expect(useRolePreviewStore.getState().preview).toBeNull();
    expect(state.push).toHaveBeenCalledWith("/settings?tab=roles&role=r1");
  });

  it("shows no preview bar in another chapter than the one the preview began in", () => {
    onComputer(MAC);
    state.downloads = { windows: null, mac: null, linux: null };
    useRolePreviewStore.setState({
      preview: {
        chapterId: "c2",
        roleId: "r1",
        roleName: "Recruitment Chair",
        permissions: [],
        returnTo: "/settings?tab=roles&role=r1",
      },
    });
    render(<ShellNotices />);
    expect(screen.queryByRole("button", { name: "Exit preview" })).toBeNull();
  });

  it("offers the app on a phone, and its close holds", () => {
    state.phone = "ios";
    const first = render(<ShellNotices />);
    expect(
      screen.getByRole("region", { name: "Frapp works best in the app" }),
    ).toBeInTheDocument();
    // Store-facing words, which Paul approves.
    expect(
      screen.getByText(
        /The app is in beta, so if the store says it isn't available yet, keep using Frapp here\./,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Get the app" }).getAttribute("href"),
    ).toBe("https://apps.apple.com/app/id6812025642");
    expect(
      screen.getByRole("link", { name: "Open the app" }).getAttribute("href"),
    ).toBe("frapp://");
    fireEvent.click(
      screen.getByRole("button", {
        name: "Dismiss the Get the app suggestion",
      }),
    );
    first.unmount();
    render(<ShellNotices />);
    expect(
      screen.queryByRole("region", { name: "Frapp works best in the app" }),
    ).toBeNull();
  });

  it("offers a vacant presidency to the officer who may claim it, and asks first (#7517)", async () => {
    onComputer(MAC);
    state.downloads = { windows: null, mac: null, linux: null };
    presidency.eligible = true;
    presidency.line =
      "As the highest-ranked remaining officer (Vice President), you can claim the presidency now.";
    presidency.claim.mockResolvedValue({
      ok: false,
      line: "Couldn't claim presidency. Someone already claimed the presidency.",
    });
    render(<ShellNotices />);
    const bar = screen.getByRole("region", {
      name: "This chapter needs a new President",
    });
    expect(bar.textContent).toContain("(Vice President)");
    fireEvent.click(screen.getByRole("button", { name: "Claim presidency" }));
    expect(presidency.claim).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Claim the presidency?",
    });
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Claim presidency" }),
    );
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          line: "Couldn't claim presidency. Someone already claimed the presidency.",
        }),
      ),
    );
    expect(presidency.claim).toHaveBeenCalledTimes(1);
  });

  it("shows nothing of the presidency to a member who can't claim it, or on a failed read", () => {
    onComputer(MAC);
    state.downloads = { windows: null, mac: null, linux: null };
    presidency.line =
      "Only a member holding the Vice President role can claim it right now.";
    const first = render(<ShellNotices />);
    expect(first.container).toBeEmptyDOMElement();
    first.unmount();
    presidency.line = "Couldn't check who can claim it. Retry in a moment.";
    const { container } = render(<ShellNotices />);
    expect(container).toBeEmptyDOMElement();
  });
});
