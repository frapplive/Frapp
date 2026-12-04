import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from "electron";
import { type UnreadMark, withUnreadDot } from "../shared/badge-overlay";
import { openAtLoginItem, quitOnCloseItem } from "./menu";

/** The tray picture's pixels: 16 points drawn at twice the size, sharp at 200%. */
const ICON_PIXELS = 32;

/**
 * The tray icon on Windows and Linux, where a closed window keeps running
 * there (macOS keeps it in the dock instead). Clicking it opens the window.
 * While anything is unread it wears a dot, cream for new messages and gold for
 * what addresses the member, since a closed window has no taskbar button to
 * carry the mark.
 */
export function createTray(options: {
  showWindow: () => void;
  onChange: () => void;
  updateItems: () => MenuItemConstructorOptions[];
  iconPath: string;
}): { rebuild: () => void; setUnread: (kind: UnreadMark["kind"]) => void } {
  const pixels = nativeImage
    .createFromPath(options.iconPath)
    .resize({ width: ICON_PIXELS, height: ICON_PIXELS })
    .toBitmap();
  const picture = (bitmap: Buffer): Electron.NativeImage =>
    nativeImage.createFromBitmap(bitmap, { width: ICON_PIXELS, height: ICON_PIXELS, scaleFactor: 2 });
  const plain = picture(pixels);
  // An icon that failed to load has no pixels to draw on.
  const whole = pixels.length === ICON_PIXELS * ICON_PIXELS * 4;
  const pictures: Record<UnreadMark["kind"], Electron.NativeImage> = {
    none: plain,
    messages: whole ? picture(withUnreadDot(pixels, ICON_PIXELS, "messages")) : plain,
    addressed: whole ? picture(withUnreadDot(pixels, ICON_PIXELS, "addressed")) : plain,
  };
  const tray = new Tray(plain);
  let shown: UnreadMark["kind"] = "none";
  tray.setToolTip(app.getName());
  const rebuild = (): void => {
    const settings = [openAtLoginItem(options.onChange), quitOnCloseItem(options.onChange)].filter(
      (item) => item !== null,
    );
    const updateItems = options.updateItems();
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Open ${app.getName()}`, click: () => options.showWindow() },
        ...(settings.length > 0 ? [{ type: "separator" } as const, ...settings] : []),
        ...(updateItems.length > 0 ? [{ type: "separator" } as const, ...updateItems] : []),
        { type: "separator" },
        { role: "quit", label: `Quit ${app.getName()}` },
      ]),
    );
  };
  rebuild();
  tray.on("click", () => options.showWindow());
  return {
    rebuild,
    setUnread: (kind) => {
      if (kind === shown) return;
      shown = kind;
      tray.setImage(pictures[kind]);
    },
  };
}
