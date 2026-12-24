import { ImageManipulator } from "expo-image-manipulator";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { measureImage, withImage } from "./render-image";

const manipulate = vi.mocked(ImageManipulator.manipulate);
const image = { width: 40, height: 30, release: vi.fn() };
const context = { resize: vi.fn(), renderAsync: vi.fn(), release: vi.fn() };

/** A step the test finishes by hand. */
function step<T>() {
  let finish!: (value: T) => void;
  let fail!: (error: Error) => void;
  const done = new Promise<T>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  return { done, finish, fail };
}

describe("withImage", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    manipulate.mockReturnValue(context as never);
    context.renderAsync.mockResolvedValue(image);
  });

  // Let go any earlier, Android cancels the render (#9010).
  it("holds the context until the render is over, and the picture until it is used", async () => {
    const render = step<typeof image>();
    const save = step<string>();
    context.renderAsync.mockReturnValue(render.done);
    const use = vi.fn(() => save.done);
    const result = withImage("file:///a.jpg", null, use);
    await Promise.resolve();
    expect(context.release).not.toHaveBeenCalled();
    render.finish(image);
    await vi.waitFor(() => expect(use).toHaveBeenCalledWith(image));
    expect(context.release).toHaveBeenCalledTimes(1);
    expect(image.release).not.toHaveBeenCalled();
    save.finish("saved");
    expect(await result).toBe("saved");
    expect(image.release).toHaveBeenCalledTimes(1);
  });

  it("frees what it holds when the render or its use fails, and says so", async () => {
    context.renderAsync.mockRejectedValueOnce(new Error("no decode"));
    await expect(withImage("file:///a.jpg", null, vi.fn())).rejects.toThrow(
      "no decode",
    );
    expect(context.release).toHaveBeenCalledTimes(1);

    const unsaved = () => Promise.reject(new Error("no room"));
    await expect(withImage("file:///a.jpg", null, unsaved)).rejects.toThrow(
      "no room",
    );
    expect(context.release).toHaveBeenCalledTimes(2);
    expect(image.release).toHaveBeenCalledTimes(1);
  });

  it.each([
    [4000, 3000, { width: 1000 }],
    [3000, 4000, { height: 1000 }],
    [1000, 800, null],
  ])(
    "brings %i by %i down to the edge it is given",
    async (width, height, to) => {
      await withImage("file:///a.jpg", { width, height, edge: 1000 }, vi.fn());
      expect(context.resize.mock.calls).toEqual(to ? [[to]] : []);
    },
  );

  it("hands on a drawn picture that is small enough, without drawing it again", async () => {
    const use = vi.fn();
    const fit = { width: 40, height: 30, edge: 1000 };
    await withImage(image as never, fit, use);
    expect(use).toHaveBeenCalledWith(image);
    expect(manipulate).not.toHaveBeenCalled();
    // Whoever drew it frees it.
    expect(image.release).not.toHaveBeenCalled();
  });

  it("measures a picture and frees it", async () => {
    expect(await measureImage("file:///a.jpg")).toEqual({
      width: 40,
      height: 30,
    });
    expect(image.release).toHaveBeenCalledTimes(1);
  });
});
