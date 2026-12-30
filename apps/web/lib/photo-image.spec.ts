import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { blurStyle, smallCopyStyle, usePhotoSource } from "./photo-image";

vi.mock("@/lib/chat/photo-preview", () => ({
  thumbhashPlaceholderUrl: (hash: string | null | undefined) =>
    hash ? `data:${hash}` : null,
}));

const URL_OF = "https://storage.test/one.jpg";
const SMALL = "https://storage.test/one-small.jpg";

describe("which copy of a photo is drawn", () => {
  it("is the smaller one, and the original once that fails", () => {
    const { result } = renderHook(() =>
      usePhotoSource({ previewUrl: SMALL, url: URL_OF, thumbhash: null }),
    );
    expect(result.current.src).toBe(SMALL);
    act(() => result.current.onError());
    expect(result.current.src).toBe(URL_OF);
    act(() => result.current.onError());
    expect(result.current.src).toBeNull();
  });

  it("is the blur once its links have expired, until new ones come", () => {
    const { result, rerender } = renderHook(
      ({ url }) => usePhotoSource({ previewUrl: null, url, thumbhash: "HASH" }),
      { initialProps: { url: URL_OF } },
    );
    act(() => result.current.onLoad());
    act(() => result.current.onError());
    expect(result.current).toMatchObject({
      src: null,
      placeholder: "data:HASH",
    });
    rerender({ url: `${URL_OF}?new` });
    expect(result.current.src).toBe(`${URL_OF}?new`);
  });

  it("says once it has loaded, and drops the blur then and not before", () => {
    const { result } = renderHook(() =>
      usePhotoSource({ previewUrl: null, url: URL_OF, thumbhash: "HASH" }),
    );
    expect(result.current).toMatchObject({
      src: URL_OF,
      loaded: false,
      placeholder: "data:HASH",
    });
    act(() => result.current.onLoad());
    expect(result.current).toMatchObject({ loaded: true, placeholder: null });
  });
});

describe("what is behind a photo until it paints", () => {
  it("is its blur stretched to the frame, or nothing without one", () => {
    expect(blurStyle("data:HASH")).toEqual({
      backgroundImage: 'url("data:HASH")',
      backgroundSize: "100% 100%",
    });
    expect(blurStyle(null)).toEqual({});
  });

  it("is its smaller copy cropped as the photo is, for one drawn at full size", () => {
    expect(smallCopyStyle(SMALL)).toEqual({
      backgroundImage: `url("${SMALL}")`,
      backgroundSize: "cover",
    });
  });
});
