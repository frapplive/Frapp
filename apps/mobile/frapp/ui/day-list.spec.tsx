import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";

vi.mock("@repo/hooks", () => ({ useChapterAccent: () => null }));
vi.mock("@/frapp/face-paint", () => ({
  FacePaint: ({ children }: { children: React.ReactNode }) => children,
}));

import { color } from "@repo/theme/phone";
import { TimeRow } from "@/frapp/ui/day-list";
import { FrappUi } from "@/frapp/ui/provider";

const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...[style].flat(Infinity).filter(Boolean));

async function draw(outline: "live" | "soon" | null) {
  let tree: ReactTestRenderer | undefined;
  await act(async () => {
    tree = create(
      <FrappUi>
        <TimeRow
          time="8:00 PM"
          title="Cabinet"
          onOpen={() => {}}
          outline={outline}
          outlineWord={outline === "live" ? "on now" : "starting soon"}
        />
      </FrappUi>,
    );
  });
  const press = tree!.root.find(
    (node) =>
      node.props.accessibilityRole === "button" &&
      typeof node.props.onPress === "function",
  );
  const row = tree!.root.findAll(
    (node) =>
      typeof node.type === "string" &&
      flat(node.props.style).minHeight !== undefined,
  )[0]!;
  return {
    label: press.props.accessibilityLabel,
    style: flat(row.props.style),
  };
}

/** web's `day-list.spec.tsx`: the outline is the sign; words only for a reader. */
describe("TimeRow's outline on the phone", () => {
  it("draws on now as a green outline and wash", async () => {
    const { label, style } = await draw("live");
    expect(style.borderColor).toBe(color.okEdge);
    expect(style.backgroundColor).toBe(color.okWash);
    expect(label).toBe("Cabinet, on now");
  });

  it("draws starting soon as a plain outline", async () => {
    const { label, style } = await draw("soon");
    expect(style.borderColor).toBe(color.lineStrong);
    expect(style.backgroundColor).toBeUndefined();
    expect(label).toBe("Cabinet, starting soon");
  });

  it("draws neither on a row that is not on or near", async () => {
    const { label, style } = await draw(null);
    expect(style.borderWidth).toBeUndefined();
    expect(label).toBe("Cabinet");
  });
});
