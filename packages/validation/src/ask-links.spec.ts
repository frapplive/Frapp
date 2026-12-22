import { describe, expect, it } from "vitest";
import {
  ASK_LINKS_MAX,
  askLinkAddresses,
  askLinkMark,
  askLinkName,
  askLinkSite,
  isDriveFileLink,
} from "./ask-links";

const DRIVE =
  "https://drive.google.com/file/d/1AbC_dEf-GhIjKlMnOp_Qr/view?usp=sharing";

describe("askLinkAddresses", () => {
  it("lists an address the answer copied whole from a source it cites", () => {
    expect(
      askLinkAddresses(`Fill out the form here: ${DRIVE}.`, [
        "Your tasks",
        `Jordan Lee, member: fill this out ${DRIVE}`,
      ]),
    ).toEqual([{ url: DRIVE, sources: [1] }]);
  });

  it("reads one written as a markdown link or in angle brackets", () => {
    const source = [`see ${DRIVE} please`];
    for (const text of [
      `[the form](${DRIVE})`,
      `[${DRIVE}](${DRIVE})`,
      `<${DRIVE}>`,
      `**${DRIVE}**`,
      `“${DRIVE}”`,
      `It is ${DRIVE}—due Friday`,
    ]) {
      expect(askLinkAddresses(text, source)).toEqual([
        { url: DRIVE, sources: [0] },
      ]);
    }
  });

  it("leaves out an address no cited source has, or has differently", () => {
    expect(askLinkAddresses("Go to https://evil.test/a", ["hello"])).toEqual(
      [],
    );
    expect(
      askLinkAddresses("Go to https://example.com/a?next=evil", [
        "https://example.com/a",
      ]),
    ).toEqual([]);
    expect(
      askLinkAddresses("Go to https://example.com/A", [
        "https://example.com/a",
      ]),
    ).toEqual([]);
  });

  it("leaves out an address the source was cut in the middle of", () => {
    const cut = "https://example.com/very/lo";
    expect(askLinkAddresses(`Here: ${cut}`, [`post ${cut}...`])).toEqual([]);
    expect(askLinkAddresses(`Here: ${cut}`, [`post ${cut}…`])).toEqual([]);
    expect(askLinkAddresses(`Here: ${cut}`, [`post ${cut}.`])).toHaveLength(1);
    // Cut just after a character an address gives back at its end.
    expect(askLinkAddresses(`Here: ${cut}`, [`post ${cut}_...`])).toEqual([]);
    expect(askLinkAddresses(`Here: ${cut}`, [`post ${cut}?…`])).toEqual([]);
    // Copied with its mark.
    expect(askLinkAddresses(`Here: ${cut}…`, [`post ${cut}…`])).toEqual([]);
  });

  it("lists each once, in the answer's order, up to the limit", () => {
    const urls = ["d", "c", "b", "a"].map((x) => `https://example.com/${x}`);
    const found = askLinkAddresses(`${urls.join(" ")} ${urls[0]}`, [
      [...urls].reverse().join(" "),
    ]);
    expect(found.map(({ url }) => url)).toEqual(urls.slice(0, ASK_LINKS_MAX));
  });
});

describe("what a link reads as", () => {
  it("is the page's title, with where it goes under it", () => {
    const link = { url: DRIVE, title: "Fall retreat waiver.pdf" };
    expect(askLinkName(link)).toBe("Fall retreat waiver.pdf");
    expect(askLinkSite(link)).toBe("Google Drive");
  });

  it("is plain about a Drive file with no name", () => {
    const link = { url: DRIVE, title: null };
    expect(askLinkName(link)).toBe("Google Drive file");
    expect(askLinkSite(link)).toBe("drive.google.com");
  });

  it("is the host of any other page with no name, said once", () => {
    const link = { url: "https://www.example.com/a/b", title: " " };
    expect(askLinkName(link)).toBe("example.com");
    expect(askLinkSite(link)).toBeNull();
  });

  it.each([
    ["https://docs.google.com/forms/d/e/1FAIpQLSabc/viewform", "Google Forms"],
    ["https://forms.gle/abcdefghijk", "Google Forms"],
    [
      "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjK/edit",
      "Google Sheets",
    ],
    ["https://docs.google.com/document/d/1AbCdEfGhIjK/edit", "Google Docs"],
    [
      "https://docs.google.com/presentation/d/1AbCdEfGhIjK/edit",
      "Google Slides",
    ],
    [
      "https://docs.google.com/a/example.edu/forms/d/1AbCdEfGhIjK/viewform",
      "Google Forms",
    ],
    ["https://app.frapp.live/events?event=1", "Frapp"],
  ])("names a site it knows by its address: %s", (url, site) => {
    expect(askLinkSite({ url, title: "Spring retreat" })).toBe(site);
  });

  it("is the site's own name when the page has none", () => {
    const form = { url: "https://forms.gle/abcdefghijk", title: null };
    expect(askLinkName(form)).toBe("Google Forms");
    expect(askLinkSite(form)).toBe("forms.gle");
  });

  it("never takes the site from what the page calls itself", () => {
    const planted = { url: "https://evil.test/x", title: "Google Drive" };
    expect(askLinkSite(planted)).toBe("evil.test");
    expect(askLinkMark(planted.url)).toBe("page");
    expect(askLinkMark("https://drive.google.com.evil.test/x")).toBe("page");
    expect(askLinkMark(DRIVE)).toBe("drive");
  });
});

describe("isDriveFileLink", () => {
  it.each([
    [DRIVE, true],
    ["https://docs.google.com/document/d/1AbCdEfGhIjKlMnOp/edit", true],
    ["https://docs.google.com/forms/d/1AbCdEfGhIjKlMnOp/edit", false],
    ["https://docs.google.com/forms/d/e/1FAIpQLSabcdefgh/viewform", false],
    ["https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp", false],
    ["https://forms.gle/abcdefghijk", false],
    ["https://example.com/", false],
  ])("%s", (url, expected) => {
    expect(isDriveFileLink(url)).toBe(expected);
  });
});
