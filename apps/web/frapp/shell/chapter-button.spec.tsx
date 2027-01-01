import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  permissions: ["members:view"] as string[],
  council: false,
  chapters: [] as object[],
  prefetch: vi.fn(),
  push: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ prefetch: state.prefetch, push: state.push }),
}));

vi.mock("@/lib/auth/select-chapter", () => ({
  useSelectChapter: () => vi.fn(),
}));
vi.mock("@repo/hooks/shell-look", async (original) => {
  const { shellLook } =
    await original<typeof import("@repo/hooks/shell-look")>();
  return {
    shellLook,
    useShellLook: () =>
      shellLook(
        { name: "Northfield", kind: state.council ? "council" : "chapter" },
        state.permissions,
      ),
  };
});
vi.mock("@repo/hooks", async () => {
  const pages = await vi.importActual<
    typeof import("@repo/hooks/settings-pages")
  >("@repo/hooks/settings-pages");
  return {
    chapterSettingsPages: pages.chapterSettingsPages,
    settingsPagesFor: pages.settingsPagesFor,
    useAccessibleChapters: () => ({ data: state.chapters }),
    useCurrentChapter: () => ({
      data: {
        id: "c1",
        name: "Northfield",
        kind: state.council ? "council" : "chapter",
      },
    }),
    // The Settings window's own rule, from this spec's grants (#6456).
    useSettingsPages: () => {
      const context = {
        permissions: state.permissions,
        platform: "web" as const,
        aiAvailable: true,
        council: state.council,
        isModuleEnabled: () => true,
      };
      const list = { pages: pages.settingsPagesFor(context), context };
      return { ...list, list, ready: true };
    },
  };
});

import { PLACE_PATHS } from "./pages";
import { ChapterButton } from "./chapter-button";

/**
 * The chapter's door (R15Shell; 3F, #6456): Chapter settings behind the
 * chapter's name for someone with a Chapter page of Settings, and Start a
 * council for everyone (#7695).
 */
describe("the chapter's name", () => {
  beforeEach(() => {
    state.permissions = ["members:view"];
    state.council = false;
    state.chapters = [];
    state.push.mockClear();
  });

  it("offers a member with no Chapter page only Start a council (#7695)", async () => {
    render(<ChapterButton form="full" onOpenSettings={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Northfield, chapter menu" }),
    );
    expect(
      (await screen.findAllByRole("menuitem")).map((item) => item.textContent),
    ).toEqual(["Start a council"]);
    await user.click(screen.getByRole("menuitem", { name: /Start a council/ }));
    expect(state.push).toHaveBeenCalledWith("/start-council");
  });

  it("opens Chapter settings for a chair with one area", async () => {
    state.permissions = ["members:view", "channels:manage"];
    const onOpenSettings = vi.fn();
    render(<ChapterButton form="full" onOpenSettings={onOpenSettings} />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Northfield, chapter menu" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /Chapter settings/ }),
    );
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    // Fetched as the menu opened, so the row doesn't wait on the server (#7605).
    expect(state.prefetch).toHaveBeenCalledWith("/settings/chapter", {
      kind: "full",
    });
  });

  it("opens Council settings for a council's officer (#7695)", async () => {
    state.permissions = ["*"];
    state.council = true;
    const onOpenSettings = vi.fn();
    render(<ChapterButton form="full" onOpenSettings={onOpenSettings} />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Northfield, chapter menu" }),
    );
    await user.click(
      await screen.findByRole("menuitem", { name: /Council settings/ }),
    );
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it("says a council's type before its school in Switch chapter", async () => {
    state.chapters = [
      {
        chapter_id: "c2",
        kind: "council",
        chapter: { name: "IFC", university: "Northfield", council_type: "ifc" },
      },
    ];
    render(<ChapterButton form="full" onOpenSettings={vi.fn()} />);
    const user = userEvent.setup();
    await user.click(
      screen.getByRole("button", { name: "Northfield, chapter menu" }),
    );
    await user.hover(
      await screen.findByRole("menuitem", { name: /Switch chapter/ }),
    );
    expect(
      await screen.findByText("Interfraternity Council · Northfield"),
    ).toBeInTheDocument();
  });

  it("opens the window at Chapter", () => {
    expect(PLACE_PATHS.chapterSettings).toBe("/settings/chapter");
  });
});
