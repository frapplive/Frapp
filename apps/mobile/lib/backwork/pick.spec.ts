import { requireOptionalNativeModule } from "expo";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { ImageManipulator } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickBackworkFiles, pickBackworkPhotos } from "./pick";

const MB = 1024 * 1024;
const files = vi.mocked(DocumentPicker.getDocumentAsync);
const photos = vi.mocked(ImagePicker);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireOptionalNativeModule).mockReturnValue({} as never);
  vi.mocked(FileSystem.getInfoAsync).mockResolvedValue({
    exists: true,
    size: 2048,
  } as never);
  photos.requestMediaLibraryPermissionsAsync.mockResolvedValue({
    granted: true,
  } as never);
});

const asset = (name: string, mimeType: string, size = 2048) => ({
  uri: `file:///cache/${name}`,
  name,
  mimeType,
  size,
});

describe("picking backwork", () => {
  it("takes every file Backwork does, and says why of each it doesn't", async () => {
    files.mockResolvedValue({
      canceled: false,
      assets: [
        asset("Exam 2.pdf", "application/pdf", 40 * MB),
        asset("Huge.pdf", "application/pdf", 101 * MB),
        asset("setup.exe", "application/octet-stream"),
        asset(
          "Week 1.pptx",
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
      ],
    } as never);
    const picked = await pickBackworkFiles();
    expect(files).toHaveBeenCalledWith(
      expect.objectContaining({ multiple: true }),
    );
    expect(picked.files).toMatchObject([
      {
        name: "Exam 2.pdf",
        path: "Exam 2.pdf",
        size: 40 * MB,
        contentType: "application/pdf",
        from: { uri: "file:///cache/Exam 2.pdf" },
      },
      { name: "Week 1.pptx" },
    ]);
    expect(new Set(picked.files.map(({ key }) => key)).size).toBe(2);
    expect(picked.turnedAway).toEqual([
      { name: "Huge.pdf", reason: "Over 100 MB" },
      { name: "setup.exe", reason: "This kind of file can't be added" },
    ]);
    expect(picked.failed).toBeUndefined();
  });

  it("loses only the photo that couldn't be made ready", async () => {
    vi.mocked(ImageManipulator.manipulate).mockImplementationOnce(() => {
      throw new Error("decode");
    });
    files.mockResolvedValue({
      canceled: false,
      assets: [
        asset("IMG_2.HEIC", "image/heic"),
        asset("Exam 2.pdf", "application/pdf"),
      ],
    } as never);
    const picked = await pickBackworkFiles();
    expect(picked.files.map(({ name }) => name)).toEqual(["Exam 2.pdf"]);
    expect(picked.turnedAway).toEqual([
      { name: "IMG_2.HEIC", reason: "It couldn't be read" },
    ]);
  });

  it("says a picker that won't open, and nothing of one that was closed", async () => {
    files.mockRejectedValueOnce(new Error("no"));
    await expect(pickBackworkFiles()).resolves.toMatchObject({
      files: [],
      failed: expect.stringContaining("Couldn't open those files"),
    });
    files.mockResolvedValueOnce({ canceled: true, assets: null } as never);
    await expect(pickBackworkFiles()).resolves.toEqual({
      files: [],
      turnedAway: [],
    });
  });

  it("takes photos by the dozen", async () => {
    photos.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: ["one", "two"].map((name) => ({
        uri: `file:///${name}.png`,
        fileName: `${name}.png`,
        mimeType: "image/png",
        fileSize: 1024,
      })),
    } as never);
    const picked = await pickBackworkPhotos();
    expect(photos.launchImageLibraryAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsMultipleSelection: true }),
    );
    expect(picked).toMatchObject({
      files: [
        { name: "one.png", contentType: "image/png" },
        { name: "two.png", contentType: "image/png" },
      ],
      turnedAway: [],
    });
  });

  it("says what to do when Photos is closed to Frapp", async () => {
    photos.requestMediaLibraryPermissionsAsync.mockResolvedValue({
      granted: false,
      canAskAgain: false,
    } as never);
    await expect(pickBackworkPhotos()).resolves.toMatchObject({
      files: [],
      failed: expect.stringContaining("Settings"),
    });
  });
});
