import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Platform, View } from "react-native";
import { isLiquidGlassAvailable } from "expo-glass-effect";

vi.mock("@expo/vector-icons", () => ({ Feather: "Feather" }));
vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { color, glass } from "@/frapp/theme";
import { Glass, GlassBackdrop, resolveGlassMode } from "@/frapp/ui/glass";
import { FrappUi } from "@/frapp/ui/provider";

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

/**
 * The Glass primitive (#6446): which recipe each phone gets, and that a
 * member who asked for less transparency gets none.
 */
describe("which glass a phone draws", () => {
  const base = {
    reduceTransparency: false,
    systemGlass: false,
    androidBlurs: false,
  };

  it("is solid under Reduce Transparency, on every phone and whatever else is true", () => {
    for (const os of ["ios", "android", "web"]) {
      expect(
        resolveGlassMode({
          os,
          reduceTransparency: true,
          systemGlass: true,
          androidBlurs: true,
        }),
      ).toBe("solid");
    }
  });

  it("is the system's own glass where an iPhone has it, and the recipe's blur where it doesn't", () => {
    expect(resolveGlassMode({ ...base, os: "ios", systemGlass: true })).toBe(
      "system",
    );
    expect(resolveGlassMode({ ...base, os: "ios" })).toBe("blur");
    expect(resolveGlassMode({ ...base, os: "web" })).toBe("blur");
  });

  it("is near solid on Android until the one switch turns its blur on", () => {
    expect(resolveGlassMode({ ...base, os: "android" })).toBe("tinted");
    expect(
      resolveGlassMode({ ...base, os: "android", androidBlurs: true }),
    ).toBe("blur");
    // The system's glass is an iPhone's: the flag means nothing elsewhere.
    expect(
      resolveGlassMode({ ...base, os: "android", systemGlass: true }),
    ).toBe("tinted");
  });
});

describe("Glass", () => {
  let tree: ReactTestRenderer | undefined;
  const reduceTransparency = vi.mocked(
    AccessibilityInfo.isReduceTransparencyEnabled,
  );
  const listen = vi.mocked(AccessibilityInfo.addEventListener);

  beforeEach(() => {
    reduceTransparency.mockResolvedValue(false);
    listen.mockClear();
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(false);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async () => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <Glass />
        </FrappUi>,
      );
    });
    return tree!;
  };
  const frame = () =>
    flat(tree!.root.findByProps({ testID: "glass" }).props.style);
  const blurs = () => tree!.root.findAllByType("BlurView" as never).length;
  const systems = () => tree!.root.findAllByType("GlassView" as never).length;

  it("blurs under the thin fill on an iPhone without the system's glass", async () => {
    await draw();
    expect(blurs()).toBe(1);
    expect(systems()).toBe(0);
    expect(frame().borderColor).toBe(glass.edge);
  });

  it("draws the system's glass where the iPhone has it, with nothing layered on it", async () => {
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    await draw();
    expect(systems()).toBe(1);
    expect(blurs()).toBe(0);
    expect(tree!.root.findAllByType("Svg" as never)).toHaveLength(0);
  });

  it("falls back to an opaque surface when Reduce Transparency is on", async () => {
    reduceTransparency.mockResolvedValue(true);
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
    await draw();
    expect(blurs()).toBe(0);
    expect(systems()).toBe(0);
    expect(frame().backgroundColor).toBe(color.float);
    // Opaque: a colour with no alpha, not the near-solid glass fill.
    expect(color.float).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("goes solid the moment the member turns Reduce Transparency on", async () => {
    await draw();
    expect(blurs()).toBe(1);
    const changed = listen.mock.calls.find(
      ([name]) => (name as string) === "reduceTransparencyChanged",
    )?.[1] as unknown as ((on: boolean) => void) | undefined;
    expect(changed).toBeDefined();
    act(() => changed!(true));
    expect(blurs()).toBe(0);
    expect(frame().backgroundColor).toBe(color.float);
  });

  it("blurs on Android only where it is handed a target, and is tinted without one (#7834)", async () => {
    const os = Platform.OS;
    const version = Platform.Version;
    Platform.OS = "android";
    (Platform as { Version: number | string }).Version = 34;
    try {
      await draw();
      expect(blurs()).toBe(0);
      expect(frame().backgroundColor).toBe(glass.fillSolid);
      const target = { current: null as View | null };
      await act(async () => {
        tree = create(
          <FrappUi>
            <GlassBackdrop value={target}>
              <Glass />
            </GlassBackdrop>
          </FrappUi>,
        );
      });
      expect(blurs()).toBe(1);
      // Before Android 12 expo-blur doesn't blur at all: near solid, not
      // see-through and sharp.
      (Platform as { Version: number | string }).Version = 30;
      await act(async () => {
        tree = create(
          <FrappUi>
            <GlassBackdrop value={target}>
              <Glass />
            </GlassBackdrop>
          </FrappUi>,
        );
      });
      expect(blurs()).toBe(0);
      expect(frame().backgroundColor).toBe(glass.fillSolid);
    } finally {
      Platform.OS = os;
      (Platform as { Version: number | string }).Version = version;
    }
  });

  it("a forced mode wins, so the gallery can show all four side by side", async () => {
    await act(async () => {
      tree = create(<Glass mode="tinted" />);
    });
    expect(blurs()).toBe(0);
    expect(frame().backgroundColor).toBe(glass.fillSolid);
  });
});
