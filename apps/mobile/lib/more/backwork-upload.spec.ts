import { digest } from "expo-crypto";
import { File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";
import { EMPTY_BACKWORK_FIELDS } from "@repo/hooks";
import { SERVER_MESSAGE_COPY, moduleDisabledMessage } from "@repo/validation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MODULE_REFUSAL_COPY } from "@/lib/module-refusal";
import { SUBSCRIPTION_REFUSAL_COPY } from "@/lib/subscription-refusal";
import { BACKWORK_UPLOAD_FAILED, uploadBackworkFile } from "./backwork-upload";

vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digest: vi.fn(),
}));

/**
 * Backwork from the phone. What these pin: it runs hash, mint, PUT, confirm
 * with the details as they were filled in, never claims a name was covered,
 * and a gate only an officer can lift comes back `final`.
 */
const fs = vi.mocked(FileSystem);
const TICKET = {
  upload_url: "https://storage.example/put",
  storage_path: "chapters/c/backwork/b/exam-2.pdf",
};
const FILE = {
  uri: "file:///cache/exam-2.pdf",
  filename: "exam-2.pdf",
  contentType: "application/pdf",
  byteSize: 4096,
};
const FIELDS = {
  ...EMPTY_BACKWORK_FIELDS,
  title: "Exam 2",
  department_code: "CHEM",
  course_number: "1100",
  document_variant: "Blank Copy",
};
const requestUploadUrl = vi.fn();
const confirm = vi.fn();
const upload = () =>
  uploadBackworkFile(FILE, FIELDS, {
    chapterId: "began-in",
    requestUploadUrl,
    confirm,
  });
const refusal = (statusCode: number, message: string) => ({
  statusCode,
  error: "Refused",
  message,
  requestId: "req_test",
});

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(File.prototype, {
    bytes: vi.fn(async () => new Uint8Array([1, 2, 3])),
  });
  vi.mocked(digest).mockResolvedValue(
    new Uint8Array(32).fill(10).buffer as ArrayBuffer,
  );
  requestUploadUrl.mockResolvedValue(TICKET);
  confirm.mockResolvedValue({});
  fs.uploadAsync.mockResolvedValue({ status: 200, body: "" } as never);
});

it("sends the file, then files it under its details", async () => {
  await expect(upload()).resolves.toEqual({
    status: "uploaded",
    title: "Exam 2",
  });
  expect(fs.uploadAsync).toHaveBeenCalledWith(
    TICKET.upload_url,
    FILE.uri,
    expect.objectContaining({ httpMethod: "PUT" }),
  );
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      storage_path: TICKET.storage_path,
      file_hash: "0a".repeat(32),
      title: "Exam 2",
      department_code: "CHEM",
      course_number: "1100",
      document_variant: "Blank Copy",
      is_redacted: false,
    }),
  );
});

it("keeps both halves in the chapter it began in", async () => {
  await upload();
  for (const call of [requestUploadUrl, confirm]) {
    expect(call).toHaveBeenCalledWith(
      expect.objectContaining({ chapterId: "began-in" }),
    );
  }
});

describe("a try that fails", () => {
  it("files nothing when the file never went up", async () => {
    fs.uploadAsync.mockResolvedValue({ status: 500, body: "" } as never);
    await expect(upload()).resolves.toMatchObject({
      status: "refused",
      reason: BACKWORK_UPLOAD_FAILED,
      final: false,
    });
    expect(confirm).not.toHaveBeenCalled();
  });

  it("says so when the phone can't read the file", async () => {
    Object.assign(File.prototype, {
      bytes: vi.fn().mockRejectedValue(new Error("gone")),
    });
    await expect(upload()).resolves.toMatchObject({
      status: "refused",
      reason: BACKWORK_UPLOAD_FAILED,
      final: false,
    });
    expect(requestUploadUrl).not.toHaveBeenCalled();
  });

  it("says a file is already there, as after a try whose answer was lost", async () => {
    const said = "A file with the same hash already exists in this chapter";
    confirm.mockRejectedValue(refusal(409, said));
    await expect(upload()).resolves.toEqual({
      status: "refused",
      reason: SERVER_MESSAGE_COPY[said],
      final: false,
    });
    expect(SERVER_MESSAGE_COPY[said]).toContain("already");
  });

  it.each([
    [
      "a lapsed chapter",
      "Chapter subscription is not active; complete checkout to use this feature.",
      SUBSCRIPTION_REFUSAL_COPY.backwork,
    ],
    [
      "Backwork switched off",
      moduleDisabledMessage("backwork"),
      MODULE_REFUSAL_COPY.backwork,
    ],
  ])("is final on %s, before or after the bytes", async (_, said, reason) => {
    requestUploadUrl.mockRejectedValueOnce(refusal(403, said));
    await expect(upload()).resolves.toMatchObject({ reason, final: true });
    confirm.mockRejectedValueOnce(refusal(403, said));
    await expect(upload()).resolves.toMatchObject({ reason, final: true });
  });
});
