import { useEffect } from "react";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OWN_PROFILE_WORDS as WORDS } from "@repo/hooks/own-profile";
import { START_WORDS } from "@repo/validation";

const state = vi.hoisted(() => ({ send: vi.fn(), toast: vi.fn() }));
vi.mock("../profile/photo-change", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSendPhoto: () => state.send,
}));
vi.mock("@repo/ui/web/toast", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(state.toast),
}));

import { useHeldPhoto, type HeldPhoto } from "./held-photo";

let photo: HeldPhoto;
const hold = (next: HeldPhoto) => {
  photo = next;
};
function Step({ onPhoto }: { onPhoto: (photo: HeldPhoto) => void }) {
  const held = useHeldPhoto();
  useEffect(() => onPhoto(held));
  return <>{held.input}</>;
}

/** jsdom draws nothing, so the print stays null: the browser's part is walked. */
describe("a photo picked before there is a chapter to keep it in", () => {
  const picture = new File(["1234"], "me.png", { type: "image/png" });
  const choose = (file: File) =>
    userEvent.upload(screen.getByLabelText(WORDS.uploadPhoto), file);

  beforeEach(() => {
    vi.clearAllMocks();
    render(<Step onPhoto={hold} />);
  });
  afterEach(cleanup);

  it("is held where it was picked, and sent once there is a chapter", async () => {
    await act(() => photo.send());
    expect(state.send).not.toHaveBeenCalled();
    await choose(picture);
    await waitFor(() => expect(photo.picked).toBe(true));
    expect(photo.picking).toBe(false);
    expect(state.send).not.toHaveBeenCalled();
    await act(() => photo.send());
    expect(state.send).toHaveBeenCalledTimes(1);
    expect(state.toast).not.toHaveBeenCalled();
  });

  it("is sent by a press that comes while its print is drawn", async () => {
    // It is never drawn.
    vi.stubGlobal("createImageBitmap", () => new Promise(() => {}));
    await choose(picture);
    expect(photo.picked).toBe(true);
    await act(() => photo.send());
    expect(state.send).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it("says so when it can't be sent, and holds nobody up", async () => {
    state.send.mockRejectedValue(new Error("offline"));
    await choose(picture);
    await waitFor(() => expect(photo.picked).toBe(true));
    await act(() => photo.send());
    expect(state.toast).toHaveBeenCalledWith(
      expect.objectContaining({ line: START_WORDS.photoFailed }),
    );
  });
});
