import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  CONFIRM_BATCH,
  uploadDiscordExport,
  type UploadTicket,
  type UploadUrlRequest,
} from "./export-upload";

/**
 * The export upload's run, shared by today's step and the new tree's
 * (#7697). The refusal cases (say why, stop after three, keep what landed
 * resumable) are pinned in both steps' specs; this pins the scan and the
 * batching the steps only see through counts.
 */

function exportFile(path: string, channel: { id: string; name: string }) {
  const body = JSON.stringify({
    guild: { id: "1", name: "Tau Nu" },
    channel: { ...channel, category: "General" },
    messages: [],
  });
  const file = new File([body], path.split("/").pop()!, {
    type: "application/json",
  });
  Object.defineProperty(file, "webkitRelativePath", { value: path });
  return file;
}

function progress() {
  return {
    reading: vi.fn(),
    uploading: vi.fn(),
    failed: vi.fn(),
    settled: vi.fn(),
    mintRefused: vi.fn(),
    unattempted: vi.fn(),
    tell: vi.fn(),
  };
}

/** Mints a ticket for every file it is asked about. */
function mintAll(vars: UploadUrlRequest): Promise<UploadTicket[]> {
  return Promise.resolve(
    vars.files.map((file) => ({
      relative_path: file.relative_path,
      storage_path: `s/${file.relative_path}`,
      upload_url: "https://signed.example/put",
      content_type: file.content_type,
    })),
  );
}

beforeEach(() => {
  global.fetch = vi.fn(async () => ({ ok: true }) as Response);
});

describe("uploadDiscordExport", () => {
  it("reads each export's header for its channel, sorted by name, and counts parts and media", async () => {
    const steps = progress();
    const staged = await uploadDiscordExport({
      files: [
        exportFile("export/b.json", { id: "2", name: "rush" }),
        exportFile("export/a.json", { id: "1", name: "general" }),
        exportFile("export/a-part2.json", { id: "1", name: "general" }),
        new File(["x"], "photo.png", { type: "image/png" }),
      ],
      importId: "import-1",
      alreadyUploaded: new Set(),
      requestUrls: vi.fn(mintAll),
      confirmUploads: vi.fn(async () => ({})),
      progress: steps,
    });
    expect(staged.guildName).toBe("Tau Nu");
    expect(staged.channels.map((c) => c.channelName)).toEqual([
      "general",
      "rush",
    ]);
    expect(staged).toMatchObject({
      exportCount: 3,
      mediaCount: 1,
      pendingUploads: 0,
    });
    expect(steps.reading).toHaveBeenCalledTimes(1);
    expect(steps.uploading).toHaveBeenCalledWith(4);
    expect(steps.unattempted).toHaveBeenCalledWith(0);
  });

  it("confirms in batches the API accepts", async () => {
    const confirmUploads = vi.fn(async () => ({}));
    const files = Array.from(
      { length: CONFIRM_BATCH + 1 },
      (_, i) => new File(["x"], `p-${i}.png`, { type: "image/png" }),
    );
    await uploadDiscordExport({
      files,
      importId: "import-1",
      alreadyUploaded: new Set(),
      requestUrls: vi.fn(mintAll),
      confirmUploads,
      progress: progress(),
    });
    expect(confirmUploads).toHaveBeenCalledTimes(2);
    const sizes = (
      confirmUploads.mock.calls as unknown as [{ storage_paths: string[] }][]
    ).map(([call]) => call.storage_paths.length);
    expect(sizes).toEqual([CONFIRM_BATCH, 1]);
  });

  it("counts a file the server sent no ticket for as failed", async () => {
    const steps = progress();
    const staged = await uploadDiscordExport({
      files: [new File(["x"], "p.png", { type: "image/png" })],
      importId: "import-1",
      alreadyUploaded: new Set(),
      requestUrls: vi.fn(async () => []),
      confirmUploads: vi.fn(async () => ({})),
      progress: steps,
    });
    expect(steps.failed).toHaveBeenCalledWith(["p.png"]);
    expect(staged.pendingUploads).toBe(1);
  });
});
