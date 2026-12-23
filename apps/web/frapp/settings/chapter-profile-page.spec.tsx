import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHAPTER_PROFILE_OVERVIEW_WORDS,
  chapterProfileSettingsFixture,
  failedChapterRead,
} from "@repo/hooks/chapter-profile-fixtures";

const state = vi.hoisted(() => ({
  settings: {} as Record<string, unknown>,
  offline: false,
  update: vi.fn(),
  patch: vi.fn(),
  setBackground: vi.fn(),
  holiday: vi.fn(),
  background: { background: "plain", holiday_season: true } as
    { background: string; holiday_season: boolean } | undefined,
  refetchChapter: vi.fn(),
  refetchConfig: vi.fn(),
  council: undefined as Record<string, unknown> | undefined,
  settingsAsked: [] as unknown[],
  removeLogo: vi.fn(),
}));
const toast = vi.hoisted(() => vi.fn());

// School and council draws on its own spec.
vi.mock("./chapter-profile-affiliations", () => ({
  SchoolAndCouncil: () => null,
}));
vi.mock("../ui/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(toast),
}));
vi.mock("@/lib/providers/network-provider", () => ({
  useNetwork: () => ({ isOffline: state.offline }),
}));
vi.mock("@/lib/downscale-image", () => ({
  downscaleImage: async (image: unknown) => image,
}));
vi.mock("@repo/hooks", async () => {
  const { chapterProfileHookMocks } =
    await import("@repo/hooks/chapter-profile-fixtures");
  const actual =
    await vi.importActual<typeof import("@repo/hooks")>("@repo/hooks");
  return {
    ...actual,
    ...chapterProfileHookMocks(state),
    useChapterProfileSettings: (options?: unknown) => {
      state.settingsAsked.push(options);
      return state.settings;
    },
    useCouncil: () => ({ data: state.council }),
    useChapterChatBackground: () => ({
      data: state.background,
      isError: false,
      refetch: vi.fn(),
    }),
    useUploadChapterLogo: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useRemoveChapterLogo: () => ({
      mutateAsync: state.removeLogo,
      isPending: false,
    }),
  };
});

import { ChapterProfilePage } from "./chapter-profile-page";

function settings(over: Record<string, unknown> = {}) {
  const refetch = {
    chapter: state.refetchChapter,
    config: state.refetchConfig,
  };
  return chapterProfileSettingsFixture(refetch, over);
}

const field = (name: string) => screen.getByRole("textbox", { name });

/** Settings › Chapter › Chapter profile in the new look (3F4, #7446; R15Settings). */
describe("Chapter profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.settings = settings();
    state.offline = false;
    state.background = { background: "plain", holiday_season: true };
    state.update.mockResolvedValue({});
    state.patch.mockResolvedValue({});
    state.setBackground.mockResolvedValue({});
  });

  it("draws the board's fields and rows in its order, each with its value", () => {
    const { container } = render(<ChapterProfilePage />);
    const said = container.textContent ?? "";
    const order = CHAPTER_PROFILE_OVERVIEW_WORDS.map((word) =>
      said.indexOf(word),
    );
    expect(order.every((at) => at >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(field("Name")).toHaveValue("Northfield");
    // Birthday posts lives on Chapter › Chat.
    expect(said).not.toContain("Birthday posts");
    expect(screen.queryByRole("button", { name: /save/i })).toBeNull();
  });

  it("saves a field when it is left, sending only that field, with a quiet check", async () => {
    render(<ChapterProfilePage />);
    await userEvent.clear(field("University"));
    await userEvent.type(field("University"), "Northfield Tech");
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.tab();
    expect(state.update).toHaveBeenCalledWith({
      university: "Northfield Tech",
    });
    expect(
      await screen.findByRole("img", { name: "Saved" }),
    ).toBeInTheDocument();
  });

  it("sends nothing for a field typed back to what is stored", async () => {
    render(<ChapterProfilePage />);
    await userEvent.type(field("Name"), "x{Backspace}{Enter}");
    expect(state.update).not.toHaveBeenCalled();
  });

  it("says a failed save in an error toast and puts the stored text back", async () => {
    state.update.mockRejectedValue(new Error("nope"));
    render(<ChapterProfilePage />);
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Northfield Alpha{Enter}");
    await vi.waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          tone: "error",
          line: "Couldn't save.",
        }),
      ),
    );
    expect(field("Name")).toHaveValue("Northfield");
    expect(screen.queryByRole("img", { name: "Saved" })).toBeNull();
  });

  it("saves once on Enter, not again when the field is then left", async () => {
    let land: (value: unknown) => void = () => {};
    state.update.mockImplementation(
      () => new Promise((resolve) => (land = resolve)),
    );
    render(<ChapterProfilePage />);
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Northfield Alpha{Enter}");
    await userEvent.tab();
    land({});
    expect(
      await screen.findByRole("img", { name: "Saved" }),
    ).toBeInTheDocument();
    await userEvent.click(field("Name"));
    await userEvent.tab();
    expect(state.update).toHaveBeenCalledTimes(1);
  });

  it("keeps, and then saves, what is typed while a save is out", async () => {
    const lands: ((value: unknown) => void)[] = [];
    state.update.mockImplementation(
      () => new Promise((resolve) => lands.push(resolve)),
    );
    render(<ChapterProfilePage />);
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "Northfield{Enter}");
    // Typed back to what is stored: nothing to send.
    expect(state.update).not.toHaveBeenCalled();
    await userEvent.type(field("Name"), " Alpha{Enter} Beta");
    expect(state.update).toHaveBeenCalledTimes(1);
    expect(state.update).toHaveBeenLastCalledWith({
      name: "Northfield Alpha",
    });
    lands[0]!({});
    expect(
      await screen.findByRole("img", { name: "Saved" }),
    ).toBeInTheDocument();
    expect(field("Name")).toHaveValue("Northfield Alpha Beta");
    await userEvent.tab();
    expect(state.update).toHaveBeenCalledTimes(2);
    expect(state.update).toHaveBeenLastCalledWith({
      name: "Northfield Alpha Beta",
    });
  });

  it("puts the stored text back on Escape", async () => {
    render(<ChapterProfilePage />);
    await userEvent.type(field("Name"), " Alpha{Escape}");
    expect(field("Name")).toHaveValue("Northfield");
  });

  it("holds its shape while the chapter loads, and offers Try again when it fails", async () => {
    state.settings = settings({
      profile: undefined,
      chapterQuery: { isError: false, refetch: state.refetchChapter },
    });
    const { rerender } = render(<ChapterProfilePage />);
    expect(
      screen.getByRole("status", { name: "Chapter profile" }),
    ).toBeInTheDocument();
    state.settings = settings({
      profile: undefined,
      chapterQuery: failedChapterRead(state.refetchChapter),
    });
    rerender(<ChapterProfilePage />);
    expect(
      screen.getByText("The chapter profile didn't load"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetchChapter).toHaveBeenCalled();
  });

  it("says in place when the config didn't load", async () => {
    state.settings = settings({
      configQuery: failedChapterRead(state.refetchConfig),
    });
    render(<ChapterProfilePage />);
    expect(
      screen.getByText("The chapter's look and details didn't load"),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(state.refetchConfig).toHaveBeenCalled();
  });

  it("holds every field offline", () => {
    state.offline = true;
    render(<ChapterProfilePage />);
    expect(field("Name")).toBeDisabled();
    expect(field("Donation link")).toBeDisabled();
  });

  it("shows each field as a fact, under View only, for a role that can't change it", () => {
    state.settings = settings({ canManage: false, canEditProfile: false });
    render(<ChapterProfilePage />);
    // Facts with a lock, never greyed fields or a sentence under them.
    expect(screen.queryByRole("textbox", { name: "Name" })).toBeNull();
    expect(screen.getAllByText("Northfield").length).toBeGreaterThan(0);
    const viewOnly = screen.getByRole("button", {
      name: "View only. Locked for your role",
    });
    expect(viewOnly).toHaveAttribute("data-view-only");
    expect(viewOnly).toHaveTextContent("View only");
    // A blank field says so in words.
    expect(screen.getByText("Not set")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Locked for your role" }).length,
    ).toBeGreaterThanOrEqual(3);
    expect(screen.queryByText(/Your role can't/)).toBeNull();
  });

  it.each([
    ["Chapter mark", "Short name"],
    ["Accent color", "Custom color"],
    ["Chat background", "Holiday background this season"],
    ["Identity and founding", "Founded year"],
    ["School and council", "IFC Fraternity"],
    ["Vocabulary", "Points term"],
  ])("opens %s from its row, and goes back", async (row, inside) => {
    render(<ChapterProfilePage />);
    await userEvent.click(screen.getByRole("button", { name: row }));
    expect(screen.getAllByText(inside).length).toBeGreaterThan(0);
    await userEvent.click(
      screen.getByRole("button", { name: "Chapter profile" }),
    );
    expect(field("Name")).toBeInTheDocument();
  });

  it("removes the logo only after asking (#7900)", async () => {
    state.removeLogo.mockResolvedValue({});
    state.settings = settings({ logoUrl: "https://example.test/logo.png" });
    render(<ChapterProfilePage view="mark" />);
    await userEvent.click(screen.getByRole("button", { name: "Remove logo" }));
    expect(state.removeLogo).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog", {
      name: "Remove the chapter's logo?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Remove logo" }),
    );
    expect(state.removeLogo).toHaveBeenCalled();
  });

  it("opens a page from the address", () => {
    render(<ChapterProfilePage view="vocabulary" />);
    expect(screen.getByText("Points term")).toBeInTheDocument();
  });

  it("checks the founded year before sending anything", async () => {
    render(<ChapterProfilePage view="identity" />);
    await userEvent.clear(field("Founded year"));
    await userEvent.type(field("Founded year"), "1600{Enter}");
    expect(
      await screen.findByText(/Enter a year between 1776/),
    ).toBeInTheDocument();
    expect(state.patch).not.toHaveBeenCalled();
    await userEvent.clear(field("Founded year"));
    await userEvent.type(field("Founded year"), "1905{Enter}");
    expect(state.patch).toHaveBeenCalledWith({
      branding: { founded_at: 1905 },
    });
  });

  it("shows every Vocabulary word as a fact for a role that can't change them", () => {
    state.settings = settings({ canManage: false, canEditProfile: false });
    render(<ChapterProfilePage view="vocabulary" />);
    expect(screen.queryAllByRole("textbox")).toHaveLength(0);
    expect(screen.getByText("Points term")).toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Locked for your role" }).length,
    ).toBeGreaterThan(1);
    expect(
      screen.getByRole("button", {
        name: "View only. Locked for your role",
      }),
    ).toBeInTheDocument();
  });

  it("holds every Vocabulary word offline", () => {
    state.offline = true;
    render(<ChapterProfilePage view="vocabulary" />);
    const words = screen.getAllByRole("textbox");
    expect(words.length).toBeGreaterThan(1);
    for (const word of words) expect(word).toBeDisabled();
  });

  it("draws no Accent swatches for a role that can't change them, only the color as a fact", () => {
    state.settings = settings({ canManage: false, canEditProfile: false });
    render(<ChapterProfilePage view="accent" />);
    expect(
      screen
        .queryAllByRole("button")
        .filter((button) => button.hasAttribute("aria-pressed")),
    ).toHaveLength(0);
    expect(screen.queryByRole("textbox", { name: "Custom color" })).toBeNull();
    // A reader sees the color by its swatch's name, not its hex.
    expect(screen.getByText("Color")).toBeInTheDocument();
    const lock = screen.getByRole("button", {
      name: "Locked for your role",
    });
    expect(lock.parentElement).toHaveTextContent(/^Purple$/);
    expect(
      screen.getByRole("button", {
        name: "View only. Locked for your role",
      }),
    ).toBeInTheDocument();
  });

  it("holds every Accent swatch offline", async () => {
    state.offline = true;
    render(<ChapterProfilePage view="accent" />);
    const swatches = screen
      .getAllByRole("button")
      .filter((button) => button.hasAttribute("aria-pressed"));
    expect(swatches.length).toBeGreaterThan(1);
    for (const swatch of swatches) expect(swatch).toBeDisabled();
    expect(field("Custom color")).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Crimson" }));
    expect(state.update).not.toHaveBeenCalled();
  });

  it("puts the stored swatch back as the pressed one when its save fails", async () => {
    let fail: (error: unknown) => void = () => {};
    state.update.mockImplementation(
      () => new Promise((_, reject) => (fail = reject)),
    );
    render(<ChapterProfilePage view="accent" />);
    const purple = screen.getByRole("button", { name: "Purple" });
    const crimson = screen.getByRole("button", { name: "Crimson" });
    expect(purple).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(crimson);
    expect(crimson).toHaveAttribute("aria-pressed", "true");
    expect(purple).toHaveAttribute("aria-pressed", "false");
    fail(new Error("nope"));
    await vi.waitFor(() =>
      expect(purple).toHaveAttribute("aria-pressed", "true"),
    );
    expect(crimson).toHaveAttribute("aria-pressed", "false");
  });

  it("hides Greek letters for an organization that never shows them", () => {
    state.settings = settings({ lettersHidden: true });
    render(<ChapterProfilePage view="identity" />);
    expect(screen.queryByRole("textbox", { name: "Greek letters" })).toBeNull();
  });

  it("asks before switching the organization type", async () => {
    render(<ChapterProfilePage view="type" />);
    await userEvent.click(screen.getByRole("radio", { name: /NPC Sorority/ }));
    expect(state.patch).not.toHaveBeenCalled();
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("Switch to NPC Sorority?"),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Switch archetype" }),
    );
    expect(state.patch).toHaveBeenCalledWith(
      expect.objectContaining({ org_archetype: "npc" }),
    );
  });

  it("says a failed type switch", async () => {
    state.patch.mockRejectedValue(new Error("nope"));
    render(<ChapterProfilePage view="type" />);
    await userEvent.click(screen.getByRole("radio", { name: /NPC Sorority/ }));
    await userEvent.click(
      screen.getByRole("button", { name: "Switch archetype" }),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't switch the organization type.",
      }),
    );
  });

  it("saves each word on its own, Points term's two included", async () => {
    render(<ChapterProfilePage view="vocabulary" />);
    expect(field("One")).toHaveAttribute("placeholder", "point");
    await userEvent.type(field("More than one"), "merits");
    await userEvent.tab();
    expect(state.patch).toHaveBeenCalledWith({
      vocabulary: { points: "merits" },
    });
  });

  it("saves a swatch at once and says a failure", async () => {
    state.update.mockRejectedValue(new Error("nope"));
    render(<ChapterProfilePage view="accent" />);
    await userEvent.click(screen.getByRole("button", { name: "Crimson" }));
    expect(state.update).toHaveBeenCalledWith({ accent_color: "#A6192E" });
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({
        line: "Couldn't save the accent color.",
      }),
    );
  });

  it("saves a background at once, and the holiday switch", async () => {
    render(<ChapterProfilePage view="background" />);
    await userEvent.click(screen.getByRole("radio", { name: "Midnight" }));
    expect(state.setBackground).toHaveBeenCalledWith({
      background: "midnight",
      photo: undefined,
    });
    await userEvent.click(
      screen.getByRole("switch", { name: "Holiday background this season" }),
    );
    expect(state.holiday).toHaveBeenCalledWith(false, expect.anything());
  });

  it("saves the short name and the letters switch as their own keys", async () => {
    render(<ChapterProfilePage view="mark" />);
    await userEvent.type(field("Short name"), "NF{Enter}");
    expect(state.patch).toHaveBeenCalledWith({
      branding: { short_name: "NF" },
    });
    await userEvent.click(
      screen.getByRole("switch", { name: "Show Greek letters" }),
    );
    expect(state.patch).toHaveBeenCalledWith({
      branding: { show_greek_letters: false },
    });
  });

  it("holds the mark offline for a manager, never as a role's lock", () => {
    state.offline = true;
    render(<ChapterProfilePage view="mark" />);
    expect(field("Short name")).toBeDisabled();
    expect(
      screen.getByRole("switch", { name: "Show Greek letters" }),
    ).toBeDisabled();
    expect(
      screen.queryByRole("button", { name: "Locked for your role" }),
    ).toBeNull();
    state.offline = false;
  });
});

/** A council's profile in the new Settings (3H step 3, #7695). */
describe("Council profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.settingsAsked = [];
    state.settings = settings();
    state.update.mockResolvedValue({});
    state.council = {
      council_type: "ifc",
      verified: false,
      school: { name: "Rensselaer Polytechnic Institute" },
    };
  });

  const context = {
    council: true,
    platform: "web" as const,
    permissions: ["*"],
  };

  it("draws the name, the council's facts, Logo and Accent, and no config rows", () => {
    const { container } = render(<ChapterProfilePage context={context} />);
    expect(field("Name")).toHaveValue("Northfield");
    const said = container.textContent ?? "";
    expect(said).toContain("Interfraternity Council");
    expect(said).toContain("Rensselaer Polytechnic Institute");
    expect(said).toContain("Pending approval");
    expect(said).toContain("Logo");
    expect(said).toContain("Accent color");
    for (const chapterOnly of [
      "University",
      "Donation link",
      "Chat background",
      "About the chapter",
    ]) {
      expect(said).not.toContain(chapterOnly);
    }
    // The config read is never asked for: its route refuses a council.
    expect(state.settingsAsked).toEqual([{ council: true }]);
  });

  it("saves the council's name when it is left", async () => {
    render(<ChapterProfilePage context={context} />);
    await userEvent.clear(field("Name"));
    await userEvent.type(field("Name"), "RPI IFC");
    await userEvent.tab();
    expect(state.update).toHaveBeenCalledWith({ name: "RPI IFC" });
  });

  it("opens Accent color and comes back to Council profile", async () => {
    render(<ChapterProfilePage context={context} />);
    await userEvent.click(screen.getByRole("button", { name: /Accent color/ }));
    await userEvent.click(
      screen.getByRole("button", { name: /Council profile/ }),
    );
    expect(field("Name")).toBeInTheDocument();
  });
});
