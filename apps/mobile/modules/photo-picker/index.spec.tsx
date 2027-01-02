import { act, createRef, type ComponentProps } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { Platform } from "react-native";
import { beforeEach, describe, expect, it, vi } from "vitest";

const native = vi.hoisted(() => ({
  module: vi.fn<() => unknown>(),
  view: vi.fn(),
  deselect: vi.fn<(ids: string[]) => Promise<void>>(),
}));

vi.mock("expo", async () => {
  const { useImperativeHandle } = await import("react");
  function NativeView(props: { ref?: React.Ref<unknown> }) {
    useImperativeHandle(props.ref, () => ({ deselect: native.deselect }), []);
    return null;
  }
  return {
    requireOptionalNativeModule: native.module,
    requireNativeView: native.view.mockImplementation(() => NativeView),
  };
});

import {
  dropLibraryFile,
  isPhotoLibraryAvailable,
  listenForLibraryFiles,
  PhotoLibrary,
  resetPhotoLibraryForTests,
  type PhotoLibraryRef,
} from "./index";

type Props = ComponentProps<typeof PhotoLibrary>;

function handlers() {
  return {
    onPick: vi.fn<Props["onPick"]>(),
    onUnpick: vi.fn<Props["onUnpick"]>(),
    onDone: vi.fn<Props["onDone"]>(),
    onUnavailable: vi.fn<Props["onUnavailable"]>(),
  };
}

function render(props: Partial<Props> = {}) {
  const on = handlers();
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <PhotoLibrary limit={10} expanded={false} shown {...on} {...props} />,
    );
  });
  return { tree, on };
}

/** The props the native view was given. */
function nativeProps(tree: ReactTestRenderer) {
  const view = tree.root.find(
    (node) => node !== tree.root && typeof node.props.shown === "boolean",
  );
  return view.props as {
    limit: number;
    expanded: boolean;
    shown: boolean;
  } & Record<
    "onPick" | "onUnpick" | "onDone" | "onUnavailable",
    (event: { nativeEvent: object }) => void
  >;
}

const pick = {
  id: "asset-1",
  kind: "photo" as const,
  uri: "file:///cache/photo-library/a.heic",
  fileName: "IMG_0001.heic",
  mimeType: "image/heic",
};

beforeEach(() => {
  vi.clearAllMocks();
  resetPhotoLibraryForTests();
  Platform.OS = "ios";
  native.module.mockReturnValue({ isInlineAvailable: () => true });
  native.deselect.mockResolvedValue(undefined);
});

describe("isPhotoLibraryAvailable", () => {
  it("is true when the binary's module says the phone can", () => {
    expect(isPhotoLibraryAvailable()).toBe(true);
  });

  it("is false on a binary without the module", () => {
    native.module.mockReturnValue(null);
    expect(isPhotoLibraryAvailable()).toBe(false);
  });

  it("is false when the module has no answer or says no", () => {
    native.module.mockReturnValue({});
    expect(isPhotoLibraryAvailable()).toBe(false);
    resetPhotoLibraryForTests();
    native.module.mockReturnValue({ isInlineAvailable: () => false });
    expect(isPhotoLibraryAvailable()).toBe(false);
  });

  it("is false when asking throws", () => {
    native.module.mockImplementation(() => {
      throw new Error("no native modules here");
    });
    expect(isPhotoLibraryAvailable()).toBe(false);
  });

  it("is false on the web without asking for the module", () => {
    Platform.OS = "web";
    expect(isPhotoLibraryAvailable()).toBe(false);
    expect(native.module).not.toHaveBeenCalled();
  });

  it("asks the binary once", () => {
    isPhotoLibraryAvailable();
    isPhotoLibraryAvailable();
    expect(native.module).toHaveBeenCalledTimes(1);
  });
});

describe("PhotoLibrary", () => {
  it("draws nothing and never asks for the native view where it can't be shown", () => {
    native.module.mockReturnValue(null);
    const { tree } = render();
    expect(tree.toJSON()).toBeNull();
    expect(native.view).not.toHaveBeenCalled();
  });

  it("asks for the native view only when it is drawn", () => {
    expect(native.view).not.toHaveBeenCalled();
    render();
    render();
    expect(native.view).toHaveBeenCalledTimes(1);
    expect(native.view).toHaveBeenCalledWith(
      "FrappPhotoPicker",
      "FrappPhotoPickerView",
    );
  });

  it("passes its state down, with a limit of at least one", () => {
    const { tree } = render({ limit: 0, expanded: true, shown: false });
    expect(nativeProps(tree)).toMatchObject({
      limit: 1,
      expanded: true,
      shown: false,
    });
  });

  it("unwraps each native event", () => {
    const { tree, on } = render();
    const props = nativeProps(tree);

    props.onPick({ nativeEvent: { picks: [pick], target: 7 } });
    expect(on.onPick).toHaveBeenCalledWith([pick]);

    props.onUnpick({ nativeEvent: { ids: ["asset-1"] } });
    expect(on.onUnpick).toHaveBeenCalledWith(["asset-1"]);

    props.onDone({ nativeEvent: {} });
    expect(on.onDone).toHaveBeenCalledWith();
  });

  it("answers false for the rest of the run once the picker can't be shown", () => {
    const { tree, on } = render();
    nativeProps(tree).onUnavailable({
      nativeEvent: { reason: "java.lang.IllegalStateException: no service" },
    });
    expect(on.onUnavailable).toHaveBeenCalledWith(
      "java.lang.IllegalStateException: no service",
    );
    expect(isPhotoLibraryAvailable()).toBe(false);
    expect(render().tree.toJSON()).toBeNull();
  });

  it("deselects through the native view", async () => {
    const ref = createRef<PhotoLibraryRef>();
    render({ ref });
    await ref.current!.deselect(["asset-1", "asset-2"]);
    expect(native.deselect).toHaveBeenCalledWith(["asset-1", "asset-2"]);
  });

  it("makes no native call to deselect nothing", async () => {
    const ref = createRef<PhotoLibraryRef>();
    render({ ref });
    await ref.current!.deselect([]);
    expect(native.deselect).not.toHaveBeenCalled();
  });

  it("resolves when the native view has gone", async () => {
    native.deselect.mockRejectedValue(new Error("view not found"));
    const ref = createRef<PhotoLibraryRef>();
    render({ ref });
    await expect(ref.current!.deselect(["asset-1"])).resolves.toBeUndefined();
  });
});

/** A module that keeps its listeners, as the binary's does. */
function moduleWithEvents() {
  const listeners = new Map<string, Set<(event: object) => void>>();
  const dropFile = vi.fn<(uri: string) => void>();
  native.module.mockReturnValue({
    isInlineAvailable: () => true,
    dropFile,
    addListener: (name: string, heard: (event: object) => void) => {
      const set = listeners.get(name) ?? new Set();
      listeners.set(name, set.add(heard));
      return { remove: () => set.delete(heard) };
    },
  });
  const send = (name: string, event: object) =>
    listeners.get(name)?.forEach((heard) => heard(event));
  return { send, dropFile };
}

describe("listenForLibraryFiles", () => {
  const heard = () => ({
    onReady: vi.fn<(file: object) => void>(),
    onFail: vi.fn<(failure: object) => void>(),
  });

  it("gives a photo its capture time and no duration, with no library drawn", () => {
    const { send } = moduleWithEvents();
    const on = heard();
    listenForLibraryFiles(on);
    const exif = { DateTimeOriginal: "2026:12:31 23:59:58" };
    send("onFileReady", {
      ...pick,
      width: 3024,
      height: 4032,
      fileSize: 9,
      exif,
    });
    expect(on.onReady).toHaveBeenCalledWith({
      ...pick,
      width: 3024,
      height: 4032,
      fileSize: 9,
      duration: null,
      exif,
    });
    expect(native.view).not.toHaveBeenCalled();
  });

  it("gives a video its duration and no exif", () => {
    const { send } = moduleWithEvents();
    const on = heard();
    listenForLibraryFiles(on);
    const video = { ...pick, kind: "video" as const, mimeType: "video/mp4" };
    send("onFileReady", {
      ...video,
      width: 1080,
      height: 1920,
      fileSize: 9,
      duration: 1500,
    });
    expect(on.onReady).toHaveBeenCalledWith({
      ...video,
      width: 1080,
      height: 1920,
      fileSize: 9,
      duration: 1500,
      exif: null,
    });
  });

  it("says which file failed by its uri", () => {
    const { send } = moduleWithEvents();
    const on = heard();
    listenForLibraryFiles(on);
    send("onFileFail", {
      id: "asset-1",
      uri: pick.uri,
      reason: "space",
      detail: "ENOSPC",
      target: 7,
    });
    expect(on.onFail).toHaveBeenCalledWith({
      id: "asset-1",
      uri: pick.uri,
      reason: "space",
      detail: "ENOSPC",
    });
    send("onFileFail", { id: "asset-1", uri: pick.uri, reason: "gone" });
    expect(on.onFail).toHaveBeenLastCalledWith({
      id: "asset-1",
      uri: pick.uri,
      reason: "gone",
    });
  });

  it("hears nothing once it stops listening", () => {
    const { send } = moduleWithEvents();
    const on = heard();
    const stop = listenForLibraryFiles(on);
    stop();
    send("onFileReady", { ...pick, width: 1, height: 1, fileSize: 1 });
    send("onFileFail", { id: "asset-1", uri: pick.uri, reason: "gone" });
    expect(on.onReady).not.toHaveBeenCalled();
    expect(on.onFail).not.toHaveBeenCalled();
  });

  it("is harmless on a binary without the module, and on the web", () => {
    native.module.mockReturnValue(null);
    expect(() => listenForLibraryFiles(heard())()).not.toThrow();
    Platform.OS = "web";
    native.module.mockClear();
    expect(() => listenForLibraryFiles(heard())()).not.toThrow();
    expect(native.module).not.toHaveBeenCalled();
  });
});

describe("dropLibraryFile", () => {
  it("tells the binary which file to stop", () => {
    const { dropFile } = moduleWithEvents();
    dropLibraryFile(pick.uri);
    expect(dropFile).toHaveBeenCalledWith(pick.uri);
  });

  it("is harmless where there is no module, or the call throws", () => {
    native.module.mockReturnValue(null);
    expect(() => dropLibraryFile(pick.uri)).not.toThrow();
    native.module.mockReturnValue({
      dropFile: () => {
        throw new Error("no such function");
      },
    });
    expect(() => dropLibraryFile(pick.uri)).not.toThrow();
  });
});
