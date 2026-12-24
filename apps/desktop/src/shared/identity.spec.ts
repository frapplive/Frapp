import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP } from "./identity";

const desktop = path.resolve(__dirname, "..", "..");

describe("the app's identity", () => {
  it("is what the app is packaged under", () => {
    const yaml = readFileSync(path.join(desktop, "electron-builder.yml"), "utf8");
    const topLevel = (key: string) => new RegExp(`^${key}: (.+)$`, "m").exec(yaml)?.[1];
    expect(topLevel("appId")).toBe(APP.id);
    expect(topLevel("productName")).toBe(APP.name);
    // The package name too: electron-builder names the Windows install folder
    // and the update download folder after it, so changing it would leave an
    // installed app's old folders behind.
    expect(/^extraMetadata:\n {2}name: (\S+)$/m.exec(yaml)?.[1]).toBe("frapp");
    expect([...yaml.matchAll(/^ {6}- ([a-z-]+)$/gm)].map((match) => match[1])).toEqual([APP.authScheme]);
  });

  it("is the scheme the web app's sign-in page opens", () => {
    const web = readFileSync(path.join(desktop, "..", "web", "lib", "desktop", "bridge.ts"), "utf8");
    expect(web).toContain(`export const DESKTOP_AUTH_SCHEME = "${APP.authScheme}";`);
  });
});
