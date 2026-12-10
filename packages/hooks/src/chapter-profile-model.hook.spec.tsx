import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useAccentPicker } from "./chapter-profile-model";
import type { ChapterProfileSettings } from "./settings-chapter-profile";

/**
 * The accent color picker: picking the color already shown sends nothing,
 * whatever its letters' case; another color is saved at once.
 */
function render(accent: string) {
  const update = { mutateAsync: vi.fn(() => Promise.resolve()) };
  const settings = {
    accent,
    orgName: null,
    canEditProfile: true,
  } as unknown as ChapterProfileSettings;
  const { result } = renderHook(() =>
    useAccentPicker({
      settings,
      update,
      isOffline: false,
      savedOrSaid: vi.fn(),
      say: vi.fn(),
    }),
  );
  return { result, update };
}

describe("useAccentPicker", () => {
  it("sends no write for the color already shown, in any case", () => {
    const { result, update } = render("#1A2B3C");
    act(() => result.current.pick("#1a2b3c"));
    act(() => result.current.pick("#1A2B3C"));
    expect(update.mutateAsync).not.toHaveBeenCalled();
  });

  it("saves another color", async () => {
    const { result, update } = render("#1A2B3C");
    await act(async () => result.current.pick("#FF0000"));
    expect(update.mutateAsync).toHaveBeenCalledWith({
      accent_color: "#FF0000",
    });
  });
});
