import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { VARIANTS, variantNamed, type VariantName } from "./variant";

const desktop = path.resolve(__dirname, "..", "..");
const read = (file: string) => readFileSync(path.join(desktop, file), "utf8");

const PACKAGING: Record<VariantName, string> = {
  production: "electron-builder.yml",
  staging: "electron-builder.staging.yml",
};

/** A top-level `key: value` line of a packaging file. */
function topLevel(yaml: string, key: string): string | undefined {
  return new RegExp(`^${key}: (.+)$`, "m").exec(yaml)?.[1];
}

describe("variantNamed", () => {
  it("is production when nothing names a variant", () => {
    expect(variantNamed(undefined)).toBe(VARIANTS.production);
    expect(variantNamed("")).toBe(VARIANTS.production);
    expect(variantNamed("production")).toBe(VARIANTS.production);
  });

  it("is staging only when named exactly", () => {
    expect(variantNamed("staging")).toBe(VARIANTS.staging);
  });

  it("refuses anything else, so a typo fails the build", () => {
    expect(() => variantNamed("stagin")).toThrow(/must be production or staging/);
    expect(() => variantNamed("Staging")).toThrow();
  });
});

describe("the two apps stay apart", () => {
  it("share no name, id, origin or sign-in scheme", () => {
    for (const field of ["appName", "appId", "origin", "authScheme"] as const) {
      expect(VARIANTS.production[field]).not.toBe(VARIANTS.staging[field]);
    }
  });

  it.each(Object.keys(PACKAGING) as VariantName[])(
    "%s is packaged under the name, id and scheme the app itself uses",
    (name) => {
      const yaml = read(PACKAGING[name]);
      const variant = VARIANTS[name];
      expect(topLevel(yaml, "extends")).toBe("./electron-builder.base.yml");
      expect(topLevel(yaml, "appId")).toBe(variant.appId);
      expect(topLevel(yaml, "productName")).toBe(variant.appName);
      // Its own package name too: electron-builder names the Windows install
      // folder and the update download folder after it, and both apps would
      // otherwise share package.json's `desktop`.
      expect(/^extraMetadata:\n {2}name: (\S+)$/m.exec(yaml)?.[1]).toBe(variant.appName.toLowerCase().replace(" ", "-"));
      // Exactly one scheme, its own.
      const schemes = [...yaml.matchAll(/^ {6}- (\S+)$/gm)].map((match) => match[1]);
      expect(schemes).toEqual([variant.authScheme]);
    },
  );

  // electron-builder joins a list in an extending file onto the base file's
  // list. A scheme in the base would be claimed by both apps, and a
  // production sign-in could then open Frapp Staging.
  it("the shared base names no identity and no scheme", () => {
    const base = read("electron-builder.base.yml");
    for (const key of ["appId", "productName", "protocols", "extends", "extraMetadata"]) {
      expect(topLevel(base, key) ?? base.match(new RegExp(`^${key}:`, "m"))).toBeNull();
    }
    expect(base).not.toContain("frapp-desktop");
  });

  // The update route serves only `Frapp-…` names with no space
  // (`SERVED_FILE`, scripts/ci/desktop-publish.mjs). electron-builder's
  // default names start with the product name, so the app whose name has a
  // space must name every file itself.
  it("Frapp Staging names every file it publishes, without a space", () => {
    const names = [...read(PACKAGING.staging).matchAll(/^ {2}artifactName: (.+)$/gm)].map((match) => match[1]);
    expect(names).toHaveLength(4);
    for (const fileName of names) expect(fileName).toMatch(/^Frapp-Staging-[^ ]+$/);
  });

  // One app can't import another, so the web app spells the schemes again
  // for the page that opens the app after a browser sign-in.
  it("the web app's sign-in page uses the same schemes", () => {
    const web = readFileSync(path.join(desktop, "..", "web", "lib", "desktop", "bridge.ts"), "utf8");
    for (const variant of Object.values(VARIANTS)) {
      expect(web).toContain(`${variant.name}: "${variant.authScheme}",`);
    }
    expect(web).toContain(`"${new URL(VARIANTS.staging.origin).hostname}"`);
  });
});
