// @vitest-environment jsdom
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { motion } from "@repo/theme/tokens";
import {
  openCamera,
  openFiles,
  openLibrary,
  openShareSheet,
} from "./system-screens";

vi.mock("expo-document-picker", () => ({ getDocumentAsync: vi.fn() }));

const file = { uri: "file:///cache/a.pdf", name: "a.pdf" };

const SCREENS = [
  ["the library", () => openLibrary({}), ImagePicker.launchImageLibraryAsync],
  ["the camera", () => openCamera({}), ImagePicker.launchCameraAsync],
  ["files", () => openFiles(["text/plain"]), DocumentPicker.getDocumentAsync],
  ["the share sheet", () => openShareSheet(file.uri, {}), Sharing.shareAsync],
] as const;

describe("the phone's own screens", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.mocked(DocumentPicker.getDocumentAsync).mockResolvedValue({
      canceled: false,
      assets: [file],
    } as never);
  });
  afterEach(() => {
    vi.useRealTimers();
    Platform.OS = "ios";
  });

  // Opened while a view is being taken away, Android loses the pick (#9010).
  it.each(SCREENS)(
    "opens %s on Android once a closing menu is gone",
    async (_, open, native) => {
      Platform.OS = "android";
      const opened = open();
      await vi.advanceTimersByTimeAsync(motion.standard.duration);
      expect(native).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(100);
      expect(native).toHaveBeenCalledTimes(1);
      await opened;
    },
  );

  it.each(SCREENS)("opens %s at once on iOS", async (_, open, native) => {
    await open();
    expect(native).toHaveBeenCalledTimes(1);
  });

  it("opens one picker for a double tap on Android", async () => {
    Platform.OS = "android";
    vi.mocked(ImagePicker.launchImageLibraryAsync).mockResolvedValue({
      canceled: false,
      assets: [],
    });
    const taps = [openLibrary({}), openLibrary({})];
    expect(await taps[1]).toEqual({ canceled: true, assets: null });
    await vi.runAllTimersAsync();
    expect(await taps[0]).toMatchObject({ canceled: false });
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(1);
    // The next tap is a new one.
    const again = openLibrary({});
    await vi.runAllTimersAsync();
    await again;
    expect(ImagePicker.launchImageLibraryAsync).toHaveBeenCalledTimes(2);
  });

  it("shares nothing once the member has moved on", async () => {
    Platform.OS = "android";
    let here = true;
    const shared = openShareSheet(file.uri, {}, () => here);
    here = false;
    await vi.runAllTimersAsync();
    await shared;
    expect(Sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("hands back the file picked, or null when there is none", async () => {
    expect(await openFiles(["text/plain"])).toBe(file);
    vi.mocked(DocumentPicker.getDocumentAsync).mockResolvedValueOnce({
      canceled: true,
      assets: null,
    });
    expect(await openFiles(["text/plain"])).toBeNull();
  });
});
