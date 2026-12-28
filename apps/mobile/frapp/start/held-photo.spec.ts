/** @vitest-environment jsdom */
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { ImageManipulator } from "expo-image-manipulator";

const said = vi.hoisted(() => ({ toast: vi.fn(), down: vi.fn() }));
const photo = vi.hoisted(() => ({
  pickProfilePhoto: vi.fn(),
  setPickedProfilePhoto: vi.fn(),
}));
vi.mock("@/lib/more/profile-photo", () => photo);
vi.mock("@repo/hooks", () => ({
  useRequestAvatarUploadUrl: () => ({ mutateAsync: vi.fn() }),
  useConfirmAvatar: () => ({ mutateAsync: vi.fn() }),
}));
vi.mock("@repo/ui/phone/toast", async () => ({
  ...(await import("@repo/hooks/test-toasts")).fakeToasts(
    said.toast,
    said.down,
  ),
}));

import { START_WORDS } from "@repo/validation";
import { useHeldPhoto } from "./held-photo";

/** A photo picked before there is a chapter to keep it in. */
const IMAGE = { uri: "file:///photo.jpg" };
const open = () => renderHook(() => useHeldPhoto()).result;
const resize = vi.fn();

/** The phone's picture tool, drawing the photo `edge` wide until it is resized. */
function drawing(edge: number, saves: () => Promise<unknown>) {
  vi.spyOn(ImageManipulator, "manipulate").mockReturnValue({
    resize,
    renderAsync: async () => ({
      width: edge,
      height: edge,
      saveAsync: saves,
      release: () => {},
    }),
    release: () => {},
  } as never);
}

beforeEach(() => {
  vi.restoreAllMocks();
  said.toast.mockReset();
  said.down.mockReset();
  photo.pickProfilePhoto
    .mockReset()
    .mockResolvedValue({ status: "picked", image: IMAGE });
  photo.setPickedProfilePhoto.mockReset().mockResolvedValue({ status: "set" });
  resize.mockReset();
  drawing(1024, async () => ({ base64: "AAAA" }));
});

it("puts it in the frame at once, and sends nothing until there is a chapter", async () => {
  const held = open();
  await act(() => held.current.pick());
  expect(held.current).toMatchObject({
    picked: true,
    picking: false,
    print: "data:image/jpeg;base64,AAAA",
  });
  // The drawing is handed a small one, not the photo itself.
  expect(resize).toHaveBeenCalledExactlyOnceWith({ width: 336 });
  expect(photo.setPickedProfilePhoto).not.toHaveBeenCalled();
  await act(() => held.current.send());
  expect(photo.setPickedProfilePhoto).toHaveBeenCalledWith(
    IMAGE,
    expect.anything(),
  );
});

it("is sent by a press that comes while its print is drawn", async () => {
  drawing(1024, () => new Promise(() => {}));
  const held = open();
  await act(async () => void held.current.pick());
  expect(held.current.picked).toBe(true);
  await act(() => held.current.send());
  expect(photo.setPickedProfilePhoto).toHaveBeenCalledTimes(1);
});

it("keeps one that couldn't be drawn: it is still theirs to send", async () => {
  vi.spyOn(ImageManipulator, "manipulate").mockImplementation(() => {
    throw new Error("no memory");
  });
  const held = open();
  await act(() => held.current.pick());
  expect(held.current).toMatchObject({ picked: true, print: null });
});

it("says why one was refused, until another is picked, and keeps the one before it", async () => {
  const held = open();
  await act(() => held.current.pick());
  photo.pickProfilePhoto.mockResolvedValueOnce({
    status: "refused",
    reason: "Too big.",
  });
  await act(() => held.current.pick());
  expect(said.toast).toHaveBeenCalledWith(
    expect.objectContaining({
      line: "Too big.",
      track: "start: photo refused",
    }),
  );
  expect(held.current.picked).toBe(true);
  expect(said.down).not.toHaveBeenCalled();
  await act(() => held.current.pick());
  expect(said.down).toHaveBeenCalledOnce();
});

it("changes nothing when the picker is closed, and sends nothing with none picked", async () => {
  photo.pickProfilePhoto.mockResolvedValueOnce({ status: "cancelled" });
  const held = open();
  await act(() => held.current.pick());
  await act(() => held.current.send());
  expect(held.current.picked).toBe(false);
  expect(photo.setPickedProfilePhoto).not.toHaveBeenCalled();
  expect(said.toast).not.toHaveBeenCalled();
});

it("says that it couldn't be sent, and gets in nobody's way", async () => {
  photo.setPickedProfilePhoto.mockResolvedValueOnce({
    status: "refused",
    reason: "Offline.",
  });
  const held = open();
  await act(() => held.current.pick());
  await act(() => held.current.send());
  expect(said.toast).toHaveBeenCalledTimes(1);
});

it("says one didn't go up in a sentence, whatever the reason", async () => {
  photo.setPickedProfilePhoto.mockResolvedValue({
    status: "refused",
    reason: "Try again in a moment.",
  });
  const held = open();
  await act(() => held.current.pick());
  await act(() => held.current.send());
  expect(said.toast).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ line: START_WORDS.photoFailed }),
  );
});
