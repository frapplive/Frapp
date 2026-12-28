import { act, create } from "react-test-renderer";
import { expect, it, vi } from "vitest";

const apple = vi.hoisted(() => vi.fn<(props: object) => null>(() => null));
vi.mock("expo-clipboard", () => ({
  isPasteButtonAvailable: true,
  ClipboardPasteButton: apple,
  getStringAsync: vi.fn(),
}));

import * as Clipboard from "expo-clipboard";
import { PasteButton } from "./paste-button";

it("is Apple's own on an iPhone, so nothing asks to read the clipboard", () => {
  const onPaste = vi.fn();
  act(() => {
    create(<PasteButton onPaste={onPaste} />);
  });
  const { onPress, ...drawn } = apple.mock.lastCall![0] as {
    onPress: (pasted: object) => void;
    acceptedContentTypes: string[];
    style: unknown;
  };
  expect(drawn.acceptedContentTypes).toEqual(["plain-text", "url"]);
  onPress({ type: "text", text: "a link" });
  onPress({ type: "image", data: "" });
  expect(onPaste.mock.calls).toEqual([["a link"], [null]]);
  expect(Clipboard.getStringAsync).not.toHaveBeenCalled();
});
