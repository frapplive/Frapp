import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessibilityInfo, Platform, View } from "react-native";
import { isLiquidGlassAvailable } from "expo-glass-effect";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { color, glass } from "@/frapp/theme";
import {
  EdgeBlur,
  Glass,
  GlassBackdrop,
  resolveGlassMode,
} from "@/frapp/ui/glass";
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

/**
 * The blur under a floating header (#7834, Paul's device test 2026-12-14):
 * messages never read sharp under the clock or through the header's glass.
 */
describe("EdgeBlur", () => {
  let tree: ReactTestRenderer | undefined;
  const reduceTransparency = vi.mocked(
    AccessibilityInfo.isReduceTransparencyEnabled,
  );

  beforeEach(() => {
    reduceTransparency.mockResolvedValue(false);
    vi.mocked(isLiquidGlassAvailable).mockReturnValue(true);
  });
  afterEach(() => {
    act(() => tree?.unmount());
    tree = undefined;
  });

  const draw = async (
    backdrop: { current: View | null } | null = null,
    side: "top" | "bottom" = "top",
  ) => {
    await act(async () => {
      tree = create(
        <FrappUi>
          <GlassBackdrop value={backdrop}>
            <EdgeBlur height={110} fade={24} side={side} />
          </GlassBackdrop>
        </FrappUi>,
      );
    });
  };
  const strips = () =>
    tree!.root
      .findAllByType("BlurView" as never)
      .map((node) => flat(node.props.style));
  const stops = () =>
    tree!.root
      .findAllByType("Stop" as never)
      .map((node) => node.props.stopOpacity as number);

  it("blurs under the clock and the header, then thins out over its fade", async () => {
    await draw();
    const edge = tree!.root.findByProps({ testID: "edge-blur" });
    expect(flat(edge.props.style).height).toBe(134);
    expect(edge.props.pointerEvents).toBe("none");
    const drawn = strips();
    expect(drawn[0]).toMatchObject({ top: 0, height: 110 });
    // The strips tile the fade with no gap, each weaker than the last.
    expect(drawn.at(-1)!.top! as number).toBe(134 - 8);
    const strengths = tree!.root
      .findAllByType("BlurView" as never)
      .map((node) => node.props.intensity as number);
    expect([...strengths].sort((a, b) => b - a)).toEqual(strengths);
    // The tint fades to nothing at the bottom.
    expect(stops().at(-1)).toBe(0);
  });

  it("hangs off the foot under the composer, the same blur mirrored (#8185)", async () => {
    await draw(null, "bottom");
    const edge = tree!.root.findByProps({ testID: "edge-blur-bottom" });
    expect(flat(edge.props.style)).toMatchObject({ bottom: 0, height: 134 });
    expect(flat(edge.props.style).top).toBeUndefined();
    const drawn = strips();
    expect(drawn[0]).toMatchObject({ bottom: 0, height: 110 });
    expect(drawn.at(-1)!.bottom! as number).toBe(134 - 8);
    // Full at the foot, nothing at its top.
    const gradient = tree!.root.findByType("LinearGradient" as never);
    expect(gradient.props).toMatchObject({ y1: "1", y2: "0" });
    expect(stops().at(-1)).toBe(0);
  });

  it("is near solid where nothing blurs, so text never shows sharp under the clock", async () => {
    const os = Platform.OS;
    const version = Platform.Version;
    Platform.OS = "android";
    (Platform as { Version: number | string }).Version = 30;
    try {
      await draw({ current: null });
      expect(strips()).toHaveLength(0);
      expect(stops()[0]).toBeGreaterThan(0.9);
    } finally {
      Platform.OS = os;
      (Platform as { Version: number | string }).Version = version;
    }
  });

  it("is the solid ground under Reduce Transparency", async () => {
    reduceTransparency.mockResolvedValue(true);
    await draw();
    expect(strips()).toHaveLength(0);
    expect(stops().slice(0, 2)).toEqual([1, 1]);
  });
});
