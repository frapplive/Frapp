import * as DocumentPicker from "expo-document-picker";
import { File } from "expo-file-system";
import {
  MEETING_TRANSCRIPT_COPY,
  readMeetingTranscriptFile,
} from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pickMeetingTranscript } from "./transcript-file";

vi.mock("@repo/validation", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@repo/validation")>();
  return {
    ...actual,
    readMeetingTranscriptFile: vi.fn(actual.readMeetingTranscriptFile),
  };
});

const getDocumentAsync = vi.mocked(DocumentPicker.getDocumentAsync);
const readText = vi.mocked(File.prototype.text);
const deleteFile = vi.mocked(File.prototype.delete);
const readTranscript = vi.mocked(readMeetingTranscriptFile);

beforeEach(() => {
  vi.clearAllMocks();
  getDocumentAsync.mockResolvedValue({ canceled: true, assets: null });
  readText.mockResolvedValue("");
});

describe("pickMeetingTranscript", () => {
  it("returns null and reads nothing when the picker is cancelled", async () => {
    await expect(pickMeetingTranscript()).resolves.toBeNull();
    expect(readText).not.toHaveBeenCalled();
    expect(deleteFile).not.toHaveBeenCalled();
  });

  it("reads the picked file with text(), passes it through readMeetingTranscriptFile, and deletes the copy", async () => {
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///cache/DocumentPicker/meeting.vtt",
          name: "meeting.vtt",
          size: 64,
          lastModified: 1700000000000,
        },
      ],
    });
    readText.mockResolvedValueOnce(
      "WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n<v Alex>Roll call</v>\n",
    );

    const result = await pickMeetingTranscript();

    expect(result).toEqual({ ok: true, text: "Alex: Roll call" });
    expect(readTranscript).toHaveBeenCalledTimes(1);
    expect(readText).toHaveBeenCalledTimes(1);
    expect((readText.mock.contexts[0] as File).uri).toBe(
      "file:///cache/DocumentPicker/meeting.vtt",
    );
    expect(deleteFile).toHaveBeenCalledTimes(1);
    expect((deleteFile.mock.contexts[0] as File).uri).toBe(
      "file:///cache/DocumentPicker/meeting.vtt",
    );
  });

  it("deletes the cached copy when reading the file rejects", async () => {
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///cache/DocumentPicker/meeting.txt",
          name: "meeting.txt",
          size: 32,
          lastModified: 1700000000000,
        },
      ],
    });
    readText.mockRejectedValueOnce(new Error("read failed"));

    await expect(pickMeetingTranscript()).resolves.toEqual({
      ok: false,
      problem: MEETING_TRANSCRIPT_COPY.unreadable,
    });
    expect(deleteFile).toHaveBeenCalledTimes(1);
    expect((deleteFile.mock.contexts[0] as File).uri).toBe(
      "file:///cache/DocumentPicker/meeting.txt",
    );
  });

  it("deletes the cached copy when readMeetingTranscriptFile rejects", async () => {
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///cache/DocumentPicker/meeting.txt",
          name: "meeting.txt",
          size: 32,
          lastModified: 1700000000000,
        },
      ],
    });
    readTranscript.mockRejectedValueOnce(new Error("unexpected failure"));

    await expect(pickMeetingTranscript()).rejects.toThrow("unexpected failure");
    expect(deleteFile).toHaveBeenCalledTimes(1);
    expect((deleteFile.mock.contexts[0] as File).uri).toBe(
      "file:///cache/DocumentPicker/meeting.txt",
    );
  });

  it("neither throws nor changes the result when delete throws", async () => {
    getDocumentAsync.mockResolvedValueOnce({
      canceled: false,
      assets: [
        {
          uri: "file:///cache/DocumentPicker/notes.txt",
          name: "notes.txt",
          size: 20,
          lastModified: 1700000000000,
        },
      ],
    });
    readText.mockResolvedValueOnce("Minutes from Tuesday");
    deleteFile.mockImplementationOnce(() => {
      throw new Error("already removed");
    });

    await expect(pickMeetingTranscript()).resolves.toEqual({
      ok: true,
      text: "Minutes from Tuesday",
    });
    expect(deleteFile).toHaveBeenCalledTimes(1);
  });
});
