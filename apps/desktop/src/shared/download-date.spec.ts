import { describe, expect, it } from "vitest";
import { DOWNLOAD_DATE_TTL_MS, DownloadDates, parsePhotoDownloadDate } from "./download-date";

const URL_A = "https://abcdefgh.supabase.co/storage/v1/object/sign/chat/a.jpg?token=x";
const NOW = Date.parse("2026-12-10T12:00:00Z");

describe("parsePhotoDownloadDate", () => {
  it("takes an https address and a real date", () => {
    expect(parsePhotoDownloadDate(URL_A, "2025-06-01T12:30:05.000Z", NOW)).toEqual({
      url: URL_A,
      date: new Date("2025-06-01T12:30:05.000Z"),
    });
  });

  it("ignores anything else", () => {
    for (const [url, at] of [
      ["http://example.com/a.jpg", "2025-06-01T00:00:00Z"],
      ["file:///etc/passwd", "2025-06-01T00:00:00Z"],
      ["https://user:pw@example.com/a.jpg", "2025-06-01T00:00:00Z"],
      ["nope", "2025-06-01T00:00:00Z"],
      [URL_A, "not a date"],
      [URL_A, "1960-01-01T00:00:00Z"],
      [URL_A, "2030-01-01T00:00:00Z"],
      [URL_A, 5],
      [42, "2025-06-01T00:00:00Z"],
    ] as const) {
      expect(parsePhotoDownloadDate(url, at, NOW)).toBeNull();
    }
  });
});

describe("DownloadDates", () => {
  it("hands a noted date to its download once", () => {
    const dates = new DownloadDates();
    const date = new Date("2025-06-01T12:00:00Z");
    dates.note(URL_A, date, NOW);
    expect(dates.take("https://other.example/b.jpg", NOW)).toBeNull();
    expect(dates.take(URL_A, NOW + 10)).toBe(date);
    expect(dates.take(URL_A, NOW + 20)).toBeNull();
  });

  it("forgets a date whose download never started", () => {
    const dates = new DownloadDates();
    dates.note(URL_A, new Date(0), NOW);
    expect(dates.take(URL_A, NOW + DOWNLOAD_DATE_TTL_MS + 1)).toBeNull();
  });

  it("keeps the newest fifty", () => {
    const dates = new DownloadDates();
    for (let i = 0; i < 51; i += 1) dates.note(`https://x.example/${i}`, new Date(i), NOW);
    expect(dates.take("https://x.example/0", NOW)).toBeNull();
    expect(dates.take("https://x.example/50", NOW)).toEqual(new Date(50));
  });

  it("finds a note under the download's escaped address", () => {
    const dates = new DownloadDates();
    const noted = parsePhotoDownloadDate("https://x.example/a?download=Sam's party.jpg", "2025-06-01T00:00:00Z", NOW)!;
    dates.note(noted.url, noted.date, NOW);
    expect(dates.take("https://x.example/a?download=Sam%27s%20party.jpg", NOW)).toEqual(noted.date);
  });
});
