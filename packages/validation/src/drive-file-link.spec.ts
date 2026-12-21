import { describe, expect, it } from "vitest";
import { driveFileThumbnailUrl, parseDriveFileLink } from "./drive-file-link";

const FILE_ID = "1AbCdEfGhIjKlMnOpQrStUv";
const DOC_LINK = `https://docs.google.com/document/d/${FILE_ID}/edit?usp=sharing`;

describe("parseDriveFileLink", () => {
  it.each([
    [DOC_LINK, FILE_ID],
    [`https://docs.google.com/spreadsheets/d/${FILE_ID}/edit#gid=0`, FILE_ID],
    [`https://docs.google.com/presentation/u/1/d/${FILE_ID}/edit`, FILE_ID],
    [`https://drive.google.com/file/d/${FILE_ID}/view?usp=drive_link`, FILE_ID],
    [`https://drive.google.com/open?id=${FILE_ID}`, FILE_ID],
    [`https://drive.google.com/uc?id=${FILE_ID}&export=download`, FILE_ID],
    [`  ${FILE_ID}  `, FILE_ID],
  ])("reads the file id in %s", (input, id) => {
    expect(parseDriveFileLink(input)).toEqual({
      kind: "file",
      fileId: id,
      resourceKey: null,
    });
  });

  it("keeps a resource key the link carries", () => {
    expect(
      parseDriveFileLink(
        `https://drive.google.com/file/d/${FILE_ID}/view?resourcekey=0-AbC_d`,
      ),
    ).toEqual({ kind: "file", fileId: FILE_ID, resourceKey: "0-AbC_d" });
  });

  it("tells a folder link apart", () => {
    expect(
      parseDriveFileLink(`https://drive.google.com/drive/folders/${FILE_ID}`),
    ).toEqual({ kind: "folder" });
  });

  it.each([
    "https://example.com/document/d/1AbCdEfGhIjKlMnOp/edit",
    "https://docs.google.com/document/d/e/2PACX-1vPublished/pub",
    "javascript:alert(1)",
    "not a link",
    `https://drive.google.com/drive/my-drive?id=${FILE_ID}`,
  ])("refuses %s", (input) => {
    expect(parseDriveFileLink(input)).toBeNull();
  });
});

describe("driveFileThumbnailUrl", () => {
  it("is Drive's own thumbnail of the file, with the link's resource key", () => {
    expect(
      driveFileThumbnailUrl(`https://drive.google.com/file/d/${FILE_ID}/view`),
    ).toBe(
      `https://drive.google.com/thumbnail?id=${FILE_ID}&sz=w1200-h630-p-rj`,
    );
    expect(
      driveFileThumbnailUrl(
        `https://drive.google.com/open?id=${FILE_ID}&resourcekey=0-AbC_d`,
      ),
    ).toBe(
      `https://drive.google.com/thumbnail?id=${FILE_ID}&sz=w1200-h630-p-rj&resourcekey=0-AbC_d`,
    );
  });

  it("is null for a folder and for any other site", () => {
    expect(
      driveFileThumbnailUrl(
        `https://drive.google.com/drive/folders/${FILE_ID}`,
      ),
    ).toBeNull();
    expect(driveFileThumbnailUrl("https://example.com/a")).toBeNull();
  });
});
