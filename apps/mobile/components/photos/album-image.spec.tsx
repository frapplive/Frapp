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
 * An album photo that can't load: in the pager the original falls back to the
 * smaller copy, then it says so in the words every viewer shares
 * (`PHOTO_LOAD_FAILED`, through `PhotoImage`'s `onFailed`). A failure is
 * remembered by URL, so a fresh signed URL is tried again.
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
  it("in the pager, falls back to the copy, then says so in the shared words", () => {
    const tree = render(true);
    act(() => drawn(tree)[0]!.props.onError());
    expect(drawn(tree)[0]!.props.source.uri).toBe(
      "https://example.test/signed/preview.jpg",
    );

    act(() => drawn(tree)[0]!.props.onError());
    expect(drawn(tree)).toHaveLength(0);
    expect(screenText(tree)).toContain(PHOTO_LOAD_FAILED);
  });

  it("tries a fresh signed URL again", () => {
    const tree = render(true);
    act(() => drawn(tree)[0]!.props.onError());
    act(() => drawn(tree)[0]!.props.onError());
    expect(drawn(tree)).toHaveLength(0);

    const fresh = { ...photo!, url: "https://example.test/signed/fresh.jpg" };
    act(() =>
      tree.update(
        <FrappThemeProvider>
          <AlbumImage image={fresh} cacheKey="p-1" style={{}} full />
        </FrappThemeProvider>,
      ),
    );
    expect(drawn(tree)[0]!.props.source.uri).toBe(
      "https://example.test/signed/fresh.jpg",
    );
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
