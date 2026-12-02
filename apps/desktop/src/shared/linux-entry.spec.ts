import { describe, expect, it } from "vitest";
import { appImageRuntime, desktopEntry, desktopEntryFileName } from "./linux-entry";
import { VARIANTS } from "./variant";

const staging = VARIANTS.staging;

describe("appImageRuntime", () => {
  it("is the file the runtime names, and nothing for any other launch", () => {
    expect(appImageRuntime({})).toBeNull();
    expect(appImageRuntime({ APPIMAGE: "" })).toBeNull();
    expect(appImageRuntime({ APPIMAGE: "/a/Frapp.AppImage" })).toEqual({
      file: "/a/Frapp.AppImage",
      mount: null,
      dataHome: null,
    });
    expect(
      appImageRuntime({ APPIMAGE: "/a/Frapp.AppImage", APPDIR: "/tmp/.mount_x", XDG_DATA_HOME: "/home/sam/data" }),
    ).toEqual({ file: "/a/Frapp.AppImage", mount: "/tmp/.mount_x", dataHome: "/home/sam/data" });
  });
});

describe("desktopEntry", () => {
  it("names the AppImage, the app and the sign-in link it answers", () => {
    const text = desktopEntry({
      appName: staging.appName,
      appImage: "/home/sam/Apps/Frapp-Staging-0.1.3100.AppImage",
      scheme: staging.authScheme,
      icon: "/home/sam/.config/frapp-staging/icon.png",
    });
    expect(text).toBe(
      [
        "[Desktop Entry]",
        "Type=Application",
        "Name=Frapp Staging",
        'Exec="/home/sam/Apps/Frapp-Staging-0.1.3100.AppImage" %U',
        "Icon=/home/sam/.config/frapp-staging/icon.png",
        "Terminal=false",
        "Categories=Network;",
        "MimeType=x-scheme-handler/frapp-desktop-staging;",
        "StartupWMClass=Frapp Staging",
        "",
      ].join("\n"),
    );
  });

  it("keeps a path with spaces or shell characters one argument", () => {
    const text = desktopEntry({
      appName: "Frapp",
      appImage: '/home/sam/My Apps/50%/a$b`c"d\\e.AppImage',
      scheme: "frapp-desktop",
      icon: null,
    });
    expect(text).toContain(
      'Exec="/home/sam/My Apps/50%%/a\\\\$b\\\\`c\\\\"d\\\\\\\\e.AppImage" %U\n',
    );
    expect(text).not.toContain("Icon=");
  });

  it("writes nothing for a path with a line break, which could add a key", () => {
    expect(
      desktopEntry({
        appName: "Frapp",
        appImage: "/tmp/a\nExec=/bin/sh",
        scheme: "frapp-desktop",
        icon: null,
      }),
    ).toBeNull();
  });

  it("is filed under the app's own id, so the two apps keep separate entries", () => {
    expect(desktopEntryFileName(VARIANTS.production.appId)).toBe(
      "live.frapp.desktop.desktop",
    );
    expect(desktopEntryFileName(staging.appId)).toBe(
      "live.frapp.desktop.staging.desktop",
    );
  });
});
