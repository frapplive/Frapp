import { describe, expect, it } from "vitest";
import {
  APP_LINK_PATHS,
  CHECK_IN_LINK_PATH,
  DASHBOARD_APP_LINK_PATHS,
  PAGES_KEPT_ON_THE_WEB,
  WEB_ADDRESSES,
} from "./index";

describe("which links open the app (#6050)", () => {
  it("claims the invite and the check-in code by name", () => {
    expect(APP_LINK_PATHS).toContain("/join");
    expect(APP_LINK_PATHS).toContain(CHECK_IN_LINK_PATH);
  });

  it("claims every page the phone has a screen for, but the ones kept on the web", () => {
    for (const row of WEB_ADDRESSES) {
      expect(DASHBOARD_APP_LINK_PATHS.includes(row.path), row.path).toBe(
        row.phone !== null && !(row.path in PAGES_KEPT_ON_THE_WEB),
      );
    }
    expect(DASHBOARD_APP_LINK_PATHS).toContain("/suggestions");
  });

  it("names each path once, whole: no wildcard and no part filled in later", () => {
    expect(new Set(APP_LINK_PATHS).size).toBe(APP_LINK_PATHS.length);
    for (const path of APP_LINK_PATHS) {
      expect(path).toMatch(/^\/[a-z-]+$/);
    }
  });

  it("keeps a page on the web only while the table has it and gives it a screen", () => {
    for (const [path, why] of Object.entries(PAGES_KEPT_ON_THE_WEB)) {
      expect(
        WEB_ADDRESSES.find((row) => row.path === path)?.phone,
        path,
      ).toBeTruthy();
      expect(why).toBeTruthy();
    }
  });
});
