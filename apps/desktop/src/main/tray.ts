import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from "electron";
import { withUnreadDot } from "../shared/badge-overlay";
import { openAtLoginItem } from "./menu";

/** The tray picture's pixels: 16 points drawn at twice the size, sharp at 200%. */
const ICON_PIXELS = 32;

/**
 * The tray icon on Windows and Linux, where a closed window keeps running
 * there (macOS keeps it in the dock instead). Clicking it opens the window.
 * While anything is unread it wears a red dot, since a closed window has no
 * taskbar button to carry the count.
 */
export function createTray(options: {
  showWindow: () => void;
  onChange: () => void;
  updateItems: () => MenuItemConstructorOptions[];
  iconPath: string;
}): { rebuild: () => void; setUnread: (unread: boolean) => void } {
  const pixels = nativeImage
    .createFromPath(options.iconPath)
    .resize({ width: ICON_PIXELS, height: ICON_PIXELS })
    .toBitmap();
  const picture = (bitmap: Buffer): Electron.NativeImage =>
    nativeImage.createFromBitmap(bitmap, { width: ICON_PIXELS, height: ICON_PIXELS, scaleFactor: 2 });
  const plain = picture(pixels);
  // An icon that failed to load has no pixels to draw on.
  const dotted = pixels.length === ICON_PIXELS * ICON_PIXELS * 4 ? picture(withUnreadDot(pixels, ICON_PIXELS)) : plain;
  const tray = new Tray(plain);
  let shown = false;
  tray.setToolTip(app.getName());
  const rebuild = (): void => {
    const loginItem = openAtLoginItem(options.onChange);
    const updateItems = options.updateItems();
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: `Open ${app.getName()}`, click: () => options.showWindow() },
        ...(loginItem ? [{ type: "separator" } as const, loginItem] : []),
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
    setUnread: (unread) => {
      if (unread === shown) return;
      shown = unread;
      tray.setImage(unread ? dotted : plain);
    },
  };
}
