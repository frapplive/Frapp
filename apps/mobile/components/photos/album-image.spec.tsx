/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { describe, expect, it } from "vitest";
import { PHOTO_LOAD_FAILED } from "@repo/validation";
import { FrappThemeProvider } from "@/lib/theme";
import { screenText } from "@/test/screen-text";
import { AlbumImage } from "./album-image";

/**
 * An album photo that can't load: in the pager it says so in the words every
 * viewer shares (`PHOTO_LOAD_FAILED`), after the original and, in a grid,
 * the copy's fallback have both been tried (`PhotoImage`'s `onFailed`).
 */
const photo = {
  url: "https://example.test/signed/original.jpg",
  preview_url: "https://example.test/signed/preview.jpg",
  thumbhash: null,
} as unknown as React.ComponentProps<typeof AlbumImage>["image"];

function render(full: boolean): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <FrappThemeProvider>
        <AlbumImage image={photo} cacheKey="p-1" style={{}} full={full} />
      </FrappThemeProvider>,
    );
  });
  return tree;
}

const drawn = (tree: ReactTestRenderer) =>
  tree.root.findAllByType("ExpoImage" as unknown as React.ElementType);

describe("AlbumImage when the photo can't load", () => {
  it("says so on the pager's page, in the shared words", () => {
    const tree = render(true);
    act(() => drawn(tree)[0]!.props.onError());

    expect(drawn(tree)).toHaveLength(0);
    expect(screenText(tree)).toContain(PHOTO_LOAD_FAILED);
  });

  it("in a grid, falls back from the copy to the original before anything else", () => {
    const tree = render(false);
    expect(drawn(tree)[0]!.props.source.uri).toBe(
      "https://example.test/signed/preview.jpg",
    );

    act(() => drawn(tree)[0]!.props.onError());
    expect(drawn(tree)[0]!.props.source.uri).toBe(
      "https://example.test/signed/original.jpg",
    );

    // A grid tile has no room for words: it keeps its box.
    act(() => drawn(tree)[0]!.props.onError());
    expect(drawn(tree)).toHaveLength(1);
    expect(screenText(tree)).not.toContain(PHOTO_LOAD_FAILED);
  });
});
