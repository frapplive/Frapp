import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shareCsv } from "./share-csv";

/**
 * The phone's Export (#3926 step 4): rows become the dashboard's CSV, written
 * to the cache under the dashboard's file name, and handed to the share
 * sheet. A failure anywhere comes back as `false` for the card to report.
 */
const createFile = vi.mocked(File.prototype.create);
const writeFile = vi.mocked(File.prototype.write);
const sharing = vi.mocked(Sharing);

beforeEach(() => {
  vi.clearAllMocks();
  sharing.isAvailableAsync.mockResolvedValue(true);
  sharing.shareAsync.mockResolvedValue(undefined);
});

describe("shareCsv", () => {
  it("writes the CSV into the cache and shares it as a CSV", async () => {
    const ok = await shareCsv(
      [{ Name: "Alex", Answer: "=1+1" }],
      "form-room-picks",
      "Export responses",
    );
    expect(ok).toBe(true);
    // The folder is new on every export, and neither platform's write makes
    // a missing parent, so it has to exist before the write.
    expect(createFile).toHaveBeenCalledTimes(1);
    expect(createFile).toHaveBeenCalledWith({ intermediates: true });
    expect(writeFile).toHaveBeenCalledTimes(1);
    expect(createFile.mock.invocationCallOrder[0]).toBeLessThan(
      writeFile.mock.invocationCallOrder[0]!,
    );
    const created = createFile.mock.contexts[0] as File;
    const written = writeFile.mock.contexts[0] as File;
    expect(written).toBe(created);
    expect(created.uri).toMatch(
      /^file:\/\/\/cache\/chat-export\/\d+\/frapp-form-room-picks-\d{4}-\d{2}-\d{2}\.csv$/,
    );
    expect(writeFile).toHaveBeenCalledWith("\uFEFFName,Answer\r\nAlex,'=1+1");
    expect(sharing.shareAsync).toHaveBeenCalledWith(created.uri, {
      dialogTitle: "Export responses",
      mimeType: "text/csv",
      UTI: "public.comma-separated-values-text",
    });
  });

  it("shares nothing when there are no rows", async () => {
    expect(await shareCsv([], "signup", "Export")).toBe(false);
    expect(createFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
  });

  it("is false and creates nothing when sharing isn't available", async () => {
    sharing.isAvailableAsync.mockResolvedValueOnce(false);
    expect(await shareCsv([{ A: "1" }], "signup", "Export")).toBe(false);
    expect(createFile).not.toHaveBeenCalled();
    expect(writeFile).not.toHaveBeenCalled();
    expect(sharing.shareAsync).not.toHaveBeenCalled();
  });

  it("is false and does not share when the write throws", async () => {
    writeFile.mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    expect(await shareCsv([{ A: "1" }], "signup", "Export")).toBe(false);
    expect(sharing.shareAsync).not.toHaveBeenCalled();
  });
});
