import { beforeEach, describe, expect, it, vi } from "vitest";
import { sortPicked, webBackworkDevice, type WebBackworkFile } from "./device";

/** What this tab does to a file before it is sent (#9546). */
const redact = vi.hoisted(() => ({
  readDocument: vi.fn(),
  coverDocument: vi.fn(),
  pageToRead: vi.fn(),
  photoToPdf: vi.fn(),
}));
const pdf = vi.hoisted(() => ({ loadPdf: vi.fn(), destroyPdf: vi.fn() }));
vi.mock("@repo/redact", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@repo/redact")>()),
  ...redact,
}));
vi.mock("@/frapp/ui/pdf", () => pdf);

const PDF = "application/pdf";
const from = (name: string, type: string, body = name): WebBackworkFile => ({
  name,
  path: `Jamie Rivers/${name}`,
  size: body.length,
  contentType: type,
  from: { file: new File([body], name, { type }) },
});
const draftFileUrl = vi.fn(async (id: string) => `https://files.test/${id}`);
const roster = vi.fn(async () => ["Jamie Rivers"]);
const make = () => webBackworkDevice({ roster, draftFileUrl });
const options = { maxWords: 100, signal: new AbortController().signal };

beforeEach(() => {
  vi.clearAllMocks();
  pdf.loadPdf.mockImplementation(async () => ({ numPages: 1 }));
  redact.readDocument.mockResolvedValue({
    pages: [{ width: 600, height: 800, chars: 90 }],
    found: {},
    words: "Exam 1",
  });
});

describe("reading a file", () => {
  it("reads a PDF with the chapter's names, and keeps them out of its path", async () => {
    const read = await make().read(from("exam.pdf", PDF), options);
    expect(read).toMatchObject({ words: "Exam 1", pages: [{ chars: 90 }] });
    expect(read.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(read.path).not.toContain("Jamie");
    expect(redact.readDocument.mock.calls[0]![1]).toHaveLength(1);
  });

  it("gives a text file's opening words without anyone's name, and no pages", async () => {
    const read = await make().read(
      from("notes.md", "text/markdown", "Limits, by Jamie Rivers"),
      options,
    );
    expect(read.pages).toBeNull();
    expect(read.words).toContain("Limits");
    expect(read.words).not.toContain("Jamie");
  });

  it("reads nothing when the chapter's names didn't load", async () => {
    roster.mockRejectedValueOnce(new Error("offline"));
    await expect(
      make().read(from("notes.md", "text/markdown"), options),
    ).rejects.toThrow("offline");
  });

  it("takes a photo it can't draw as it is, and refuses a PDF it can't open", async () => {
    redact.photoToPdf.mockRejectedValue(new Error("no decoder"));
    const photo = await make().read(from("hw.heic", "image/heic"), options);
    expect(photo.pages).toBeNull();
    pdf.loadPdf.mockRejectedValue(new Error("InvalidPDFException"));
    await expect(make().read(from("bad.pdf", PDF), options)).rejects.toThrow(
      "Damaged or password-protected",
    );
  });
});

describe("opening a file", () => {
  it("opens it once for everyone reading it, and closes it when it is let go", async () => {
    const device = make();
    const file = from("exam.pdf", PDF);
    const [one, two] = await Promise.all([
      device.open(file),
      device.open(file),
    ]);
    expect(pdf.loadPdf).toHaveBeenCalledTimes(1);
    one.close();
    device.forget(file);
    await Promise.resolve();
    expect(pdf.destroyPdf).not.toHaveBeenCalled();
    two.close();
    await vi.waitFor(() =>
      expect(pdf.destroyPdf).toHaveBeenCalledExactlyOnceWith(two.doc),
    );
  });

  it("keeps only the last few open", async () => {
    const device = make();
    for (let n = 0; n < 6; n += 1) {
      (await device.open(from(`${n}.pdf`, PDF))).close();
    }
    await vi.waitFor(() => expect(pdf.destroyPdf).toHaveBeenCalledTimes(2));
  });

  it("fetches a saved draft's file once, and again after a failure", async () => {
    const fetched = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response("# Limits"));
    const device = make();
    const file = device.stored({
      id: "d1",
      name: "notes.md",
      contentType: "text/markdown",
    });
    await expect(device.text(file)).rejects.toThrow("503");
    await expect(device.text(file)).resolves.toBe("# Limits");
    await expect(device.text(file)).resolves.toBe("# Limits");
    expect(fetched).toHaveBeenCalledTimes(2);
    expect(draftFileUrl).toHaveBeenCalledWith("d1");
    fetched.mockRestore();
  });
});

it("covers a file as a new PDF, with the hash of what is sent", async () => {
  redact.coverDocument.mockResolvedValue(new TextEncoder().encode("%PDF new"));
  const covered = await make().cover(
    from("exam.pdf", PDF),
    { 1: [{ x: 1, y: 2, width: 3, height: 4 }] },
    { smaller: false, signal: options.signal },
  );
  expect(covered.size).toBe(8);
  expect((covered.body as Blob).type).toBe(PDF);
  expect(covered.hash).toMatch(/^[0-9a-f]{64}$/);
});

it("turns away what Backwork doesn't take, each with why", () => {
  const big = new File(["x"], "big.pdf", { type: PDF });
  Object.defineProperty(big, "size", { value: 10 ** 9 });
  const { files, turnedAway } = sortPicked({
    files: [
      new File(["x"], "exam.pdf", { type: PDF }),
      new File(["x"], "recording.mp4", { type: "video/mp4" }),
      big,
    ],
    unreadable: ["Locked"],
  });
  expect(files).toMatchObject([
    { name: "exam.pdf", path: "exam.pdf", contentType: PDF },
  ]);
  expect(turnedAway).toEqual([
    { name: "Locked", reason: "It couldn't be read" },
    { name: "recording.mp4", reason: "This kind of file can't be added" },
    { name: "big.pdf", reason: expect.stringMatching(/^Over /) },
  ]);
});
