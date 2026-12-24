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
    ["/members?tab=alumni", "/directory", "nearest"],
    ["/recruitment?season=s1", "/council-recruitment", "nearest"],
    // An empty id names nothing.
    ["/suggestions?suggestion=%20&edit=1", "/suggestions", "nearest"],
  ])("%s opens %s", (address, opened, reading) => {
    const link = read(address);
    expect(link.path).toBe(opened);
    expect(link.web?.opened).toBe(reading);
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
