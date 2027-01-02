import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { APP_LINK_PATHS, WEB_ADDRESSES } from "@repo/validation";
import { readSystemLink } from "./system-link";

const ORIGIN = "https://app.frapp.live";
const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.join(here, "..", "..", "app");

/** Whether an expo-router pathname has a route file under `app/`. */
function routeExists(pathname: string): boolean {
  const name = pathname === "/" ? "index" : pathname.slice(1);
  return ["", "(app)", "(app)/(tabs)", "(auth)"].some((group) =>
    existsSync(path.join(appDir, group, `${name}.tsx`)),
  );
}

const read = (address: string) =>
  readSystemLink(`${ORIGIN}${address}`, [ORIGIN]);

/** Every way to pick none, one, two or all of `names`. */
function picks(names: readonly string[]): string[][] {
  return [
    [],
    ...names.map((name) => [name]),
    ...names.flatMap((a, i) => names.slice(i + 1).map((b) => [a, b])),
    [...names],
  ];
}

// The browser never sees an address the app claims, so one that opened the
// not-found screen would be a link that works nowhere.
describe("every link the app takes opens a screen (#6050)", () => {
  it.each(APP_LINK_PATHS)("%s, whatever its query holds", (claimed) => {
    const row = WEB_ADDRESSES.find((candidate) => candidate.path === claimed);
    // A parameter the page doesn't own (a tracker's) rides along on some.
    for (const extra of ["", "utm_source=text"]) {
      for (const names of picks(row?.params ?? [])) {
        const query = [...names.map((name) => `${name}=x1`), extra]
          .filter(Boolean)
          .join("&");
        const address = `${claimed}${query ? `?${query}` : ""}`;
        const { path: opened, web } = read(address);
        const pathname = opened.replace(ORIGIN, "").split("?")[0]!;
        expect(routeExists(pathname), `${address} → ${opened}`).toBe(true);
        expect(web, address).toMatchObject({ page: claimed.slice(1) });
        expect(web?.opened, address).not.toBe("unread");
      }
    }
  });
});

describe("a link no screen reads whole opens the nearest one (#6050)", () => {
  it.each([
    ["/suggestions", "/suggestions", "asked"],
    ["/suggestions?suggestion=s1", "/suggestion?id=s1", "asked"],
    ["/suggestions?suggestion=s1&view=new", "/suggestion?id=s1", "asked"],
    // The record, without the part the phone opens another way.
    ["/suggestions?suggestion=s1&edit=1", "/suggestion?id=s1", "nearest"],
    // No record: the page's own screen.
    ["/suggestions?view=yours", "/suggestions", "nearest"],
    ["/members?sort=name", "/directory", "asked"],
    // A view the phone has, by the web's own address for it.
    ["/members?tab=alumni", "/directory?list=alumni", "asked"],
    ["/documents?view=backwork", "/resources?view=backwork", "asked"],
    [
      "/documents?view=backwork&class=MATH%202010",
      "/resources?view=backwork&class=MATH%202010",
      "asked",
    ],
    [
      "/documents?view=backwork&panel=cleanup",
      "/resources?view=backwork",
      "nearest",
    ],
    // A Backwork file has no screen here, and its id is no document's.
    [
      "/documents?view=backwork&document=b1",
      "/resources?view=backwork",
      "asked",
    ],
    // An older link asked for the whole page, which no address does now.
    ["/events?view=tasks&full=1", "/tasks", "asked"],
    // These share a path with a phone route from before the flip, which would
    // open the bare page.
    ["/events?event=e1&tab=notes", "/event?id=e1", "nearest"],
    ["/events?event=e1&edit=1", "/event?id=e1", "nearest"],
    ["/events?task=t1&full=1", "/task?id=t1", "asked"],
    ["/events?task=t1&edit=1", "/task?id=t1", "nearest"],
    // A day beside a task is only where Calendar stood.
    ["/events?task=t1&day=2026-12-01", "/task?id=t1", "asked"],
    ["/documents?document=d1&type=minutes", "/resource-file?id=d1", "nearest"],
    ["/documents?folder=+&panel=upload", "/resources?folder=%20", "nearest"],
    ["/rush?prospect=p1&view=board", "/prospect?prospect=p1", "nearest"],
    ["/recruitment?season=s1", "/council-recruitment", "nearest"],
    [
      "/recruitment?view=chapters",
      "/council-recruitment?view=chapters",
      "asked",
    ],
    ["/chapters?view=officers", "/council-chapters?view=officers", "asked"],
    // An empty id names nothing.
    ["/suggestions?suggestion=%20&edit=1", "/suggestions", "nearest"],
  ])("%s opens %s", (address, opened, reading) => {
    const link = read(address);
    expect(link.path).toBe(opened);
    expect(link.web?.opened).toBe(reading);
  });

  it("keeps the record an address names, whatever else it carries", () => {
    for (const row of WEB_ADDRESSES) {
      if (!APP_LINK_PATHS.includes(row.path)) continue;
      for (const id of row.ids ?? []) {
        // One only another parameter gives a screen to (a chat message with no
        // channel) names nothing by itself.
        if (!read(`${row.path}?${id}=rec1`).path.includes("rec1")) continue;
        for (const other of row.params) {
          if (row.ids?.includes(other)) continue;
          const address = `${row.path}?${id}=rec1&${other}=x`;
          expect(read(address).path, address).toContain("rec1");
        }
      }
    }
  });

  it("keeps an id as it was written", () => {
    expect(read("/suggestions?suggestion=a%26b&edit=1").path).toBe(
      "/suggestion?id=a%26b",
    );
  });
});

describe("what is said about a link that opened the app", () => {
  it("names the page and never the link", () => {
    expect(read("/join?token=secret").web).toEqual({
      page: "join",
      opened: "asked",
    });
    expect(read("/check-in?event=e1&t=secret").web).toEqual({
      page: "check-in",
      opened: "asked",
    });
    expect(read("/meetings/m1").web).toEqual({
      page: "other",
      opened: "unread",
    });
    expect(read("/some-member-name").web).toEqual({
      page: "other",
      opened: "unread",
    });
  });

  it("says nothing of the app's own links or anyone else's", () => {
    for (const link of [
      "frapp://event-details?id=e1",
      "/event?id=e1",
      "https://example.com/events?event=e1",
    ]) {
      expect(readSystemLink(link, [ORIGIN]).web, link).toBeUndefined();
    }
  });
});

describe("a link that names its chapter (#9371)", () => {
  it("opens the same screen, switching to it on the way", () => {
    expect(read("/suggestions?suggestion=s1&space=c2")).toEqual({
      path: `/in-space?${new URLSearchParams({ space: "c2", to: "/suggestion?id=s1" })}`,
      web: { page: "suggestions", opened: "asked" },
    });
    expect(routeExists("/in-space")).toBe(true);
  });
});
