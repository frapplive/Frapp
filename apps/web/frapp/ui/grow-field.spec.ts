import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * A growing field is sized again when its width changes, not only when its
 * words do (#8605). jsdom lays nothing out, so each field's width and the
 * height its words need are given here.
 */
type Told = (entries: { target: Element }[]) => void;
let tell: Told = () => undefined;
let observe: ReturnType<typeof vi.fn>;
let unobserve: ReturnType<typeof vi.fn>;
let frames: (() => void)[] = [];
/** Runs what was put off to the next frame. */
const nextFrame = () => frames.splice(0).forEach((run) => run());
let growField: (typeof import("@repo/ui/web/grow-field"))["growField"];

beforeEach(async () => {
  observe = vi.fn();
  unobserve = vi.fn();
  frames = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(told: Told) {
        tell = told;
      }
      observe = observe;
      unobserve = unobserve;
      disconnect = vi.fn();
    },
  );
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => {
    frames.push(run);
    return 0;
  });
  // The observer is kept by the module, so each test reads it anew.
  vi.resetModules();
  ({ growField } = await import("@repo/ui/web/grow-field"));
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

/** A field whose words need `needs` pixels at the width it has. */
function drawField() {
  const node = document.createElement("textarea");
  document.body.append(node);
  const at = { width: 600, needs: 36, edges: 0 };
  Object.defineProperty(node, "offsetWidth", { get: () => at.width });
  Object.defineProperty(node, "scrollHeight", { get: () => at.needs });
  Object.defineProperty(node, "clientHeight", { get: () => at.needs });
  Object.defineProperty(node, "offsetHeight", {
    get: () => at.needs + at.edges,
  });
  return { node, at };
}

describe("growField", () => {
  it("sizes the field to its words", () => {
    const { node } = drawField();
    growField(node);
    expect(node.style.height).toBe("36px");
  });

  it("leaves room for the edge of a field that draws one", () => {
    const { node, at } = drawField();
    at.edges = 2;
    growField(node);
    expect(node.style.height).toBe("38px");
  });

  it("sizes it again when it narrows and when it widens", () => {
    const { node, at } = drawField();
    growField(node);
    expect(observe).toHaveBeenCalledWith(node);
    Object.assign(at, { width: 200, needs: 80 });
    tell([{ target: node }]);
    // In the next frame, never while the browser is reporting the resize.
    expect(node.style.height).toBe("36px");
    nextFrame();
    expect(node.style.height).toBe("80px");
    Object.assign(at, { width: 600, needs: 36 });
    tell([{ target: node }]);
    nextFrame();
    expect(node.style.height).toBe("36px");
  });

  it("leaves it alone when only its height changed, or it is hidden", () => {
    const { node, at } = drawField();
    growField(node);
    at.needs = 500;
    tell([{ target: node }]);
    nextFrame();
    expect(node.style.height).toBe("36px");
    at.width = 0;
    tell([{ target: node }]);
    nextFrame();
    expect(node.style.height).toBe("36px");
  });

  it("stops watching a field that has left the page", () => {
    const { node } = drawField();
    growField(node);
    node.remove();
    tell([{ target: node }]);
    expect(unobserve).toHaveBeenCalledWith(node);
  });
});
