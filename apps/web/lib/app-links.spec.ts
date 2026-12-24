import { describe, expect, it, vi } from "vitest";
import { GET as aasaRoute } from "@/app/.well-known/apple-app-site-association/route";
import { GET as assetLinksRoute } from "@/app/.well-known/assetlinks.json/route";
import { GOOGLE_CALENDAR_RETURN_PARAMS } from "@repo/hooks";
import {
  androidAssetLinks,
  appLinksResponse,
  appleAppSiteAssociation,
  deploymentNativeApp,
  GOOGLE_CALENDAR_RETURN_MARK,
} from "./app-links";

const PLAY_KEY =
  "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89";
// Built, not written out, so the secret scanner does not read it as a key.
const UPLOAD_KEY_BARE = "0f".repeat(32);

describe("apple-app-site-association (#4002)", () => {
  type Component = {
    "/": string;
    "?"?: Record<string, string>;
    exclude?: boolean;
    comment: string;
  };
  const published = (): { appIDs: string[]; components: Component[] } => {
    const file = appleAppSiteAssociation(" ABCDE12345 ") as {
      applinks: { details: { appIDs: string[]; components: Component[] }[] };
    };
    expect(file.applinks.details).toHaveLength(1);
    return file.applinks.details[0]!;
  };

  /** Whether iOS would open `address` in the app: Apple's order, first match wins. */
  const opensApp = (address: string): boolean => {
    const url = new URL(address, "https://app.frapp.live");
    const glob = (pattern: string, value: string) =>
      new RegExp(
        `^${pattern
          .replace(/[.+^${}()|[\]\\]/g, "\\$&")
          .replaceAll("*", ".*")
          .replaceAll("?", ".")}$`,
      ).test(value);
    const match = published().components.find(
      (component) =>
        glob(component["/"], url.pathname) &&
        Object.entries(component["?"] ?? {}).every(([name, pattern]) =>
          glob(pattern, url.searchParams.get(name) ?? ""),
        ),
    );
    return match !== undefined && match.exclude !== true;
  };

  it("names the Team ID's live.frapp.mobile, and says what each entry is for", () => {
    const { appIDs, components } = published();
    expect(appIDs).toEqual(["ABCDE12345.live.frapp.mobile"]);
    for (const component of components) {
      expect(component.comment, component["/"]).toBeTruthy();
    }
  });

  it.each([
    "/join?token=abc",
    "/check-in?event=e1&t=x",
    "/suggestions",
    "/suggestions?suggestion=s1",
    "/chat?channel=c1&message=m1",
    "/events?event=e1",
    "/members?member=m1",
    "/documents?folder=f1",
  ])("opens %s in the app", (address) => {
    expect(opensApp(address)).toBe(true);
  });

  it.each([
    // Never the whole site, nor a page the app has no screen for.
    "/",
    "/sign-in?redirectTo=%2Fsuggestions",
    "/auth/callback?code=abc&next=%2Fchat",
    "/desktop-sign-in",
    "/found",
    "/backwork",
    "/meetings/m1/notes",
    "/joined",
    "/join/x",
    // Where Google, Discord, Apple and Stripe send a browser back to.
    "/settings/linked-apps?gcal=confirm&gcal_code=c&gcal_state=s",
    "/preferences?section=apps&discord=confirm&handshake=h",
    "/preferences?section=account&linking=google",
    "/billing?checkout=success",
    "/events?gcal=confirm&gcal_code=c&gcal_state=s",
    "/events?gcal=denied",
  ])("leaves %s in the browser", (address) => {
    expect(opensApp(address)).toBe(false);
  });

  it("reads Google Calendar's return by the mark the web reads it by", () => {
    expect(GOOGLE_CALENDAR_RETURN_PARAMS[0]).toBe(GOOGLE_CALENDAR_RETURN_MARK);
  });

  it.each([
    undefined,
    "",
    "abcde12345",
    "ABCDE1234",
    "ABCDE123456",
    "ABCDE.1234",
  ])("publishes nothing for a missing or malformed Team ID (%s)", (value) => {
    expect(appleAppSiteAssociation(value)).toBeNull();
  });
});

describe("assetlinks.json (#4002)", () => {
  it("lists every valid fingerprint once, in Google's colon form", () => {
    const links = androidAssetLinks(
      `${PLAY_KEY.toLowerCase()}, ${UPLOAD_KEY_BARE},${PLAY_KEY}`,
    );
    expect(links).toEqual([
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: "live.frapp.mobile",
          sha256_cert_fingerprints: [PLAY_KEY, Array(32).fill("0F").join(":")],
        },
      },
    ]);
  });

  it("drops a value that isn't a SHA-256, and publishes nothing if none is left", () => {
    expect(androidAssetLinks("AB:CD, not-a-key")).toBeNull();
    expect(androidAssetLinks(undefined)).toBeNull();
  });
});

describe("the routes", () => {
  it("answer 404 when unset, as the origin did before they existed", async () => {
    vi.stubEnv("NEXT_PUBLIC_APPLE_TEAM_ID", "");
    vi.stubEnv("NEXT_PUBLIC_ANDROID_APP_CERT_SHA256", "");
    try {
      expect(aasaRoute().status).toBe(404);
      expect(assetLinksRoute().status).toBe(404);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("publish from the documented variables once they are set", async () => {
    vi.stubEnv("NEXT_PUBLIC_APPLE_TEAM_ID", "ABCDE12345");
    vi.stubEnv("NEXT_PUBLIC_ANDROID_APP_CERT_SHA256", PLAY_KEY);
    try {
      const aasa = aasaRoute();
      expect(aasa.status).toBe(200);
      expect(await aasa.json()).toEqual(
        appleAppSiteAssociation("ABCDE12345", deploymentNativeApp()),
      );
      const links = assetLinksRoute();
      expect(links.status).toBe(200);
      expect(await links.json()).toEqual(
        androidAssetLinks(PLAY_KEY, deploymentNativeApp()),
      );
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("serve JSON with an explicit content type, since the iOS file has no extension", async () => {
    const response = appLinksResponse({ applinks: {} });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(await response.json()).toEqual({ applinks: {} });
  });
});

describe("each deployment names its own environment's app (2026-11-17)", () => {
  it("names the store app on production and Frapp Staging everywhere else", () => {
    expect(deploymentNativeApp("production").id).toBe("live.frapp.mobile");
    expect(deploymentNativeApp("preview").id).toBe("live.frapp.mobile.staging");
    expect(deploymentNativeApp(undefined).id).toBe("live.frapp.mobile.staging");
  });

  it("publishes the staging app's id on the staging origin's files", () => {
    const staging = deploymentNativeApp("preview");
    expect(appleAppSiteAssociation("ABCDE12345", staging)).toMatchObject({
      applinks: {
        details: [{ appIDs: ["ABCDE12345.live.frapp.mobile.staging"] }],
      },
    });
    expect(androidAssetLinks(PLAY_KEY, staging)).toMatchObject([
      { target: { package_name: "live.frapp.mobile.staging" } },
    ]);
  });
});
