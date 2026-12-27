import { look } from "../look/look";

/** A code to scan, dark on white whatever it stands on. */
export const scanCodeLook = look({
  name: "scan-code",
  variants: { size: ["phone", "small", "web"] },
  parts: {
    tile: {
      base: {
        width: "full",
        aspectRatio: 1,
        overflow: "hidden",
        backgroundColor: "mainButton",
        borderRadius: "pane",
      },
      when: {
        size: {
          phone: { maxWidth: "qrCodePhone", borderRadius: "group" },
          small: { maxWidth: "qrCodeSmall", borderRadius: "group" },
          web: { maxWidth: "qrCode", borderRadius: "group" },
        },
      },
    },
    squares: { base: { width: "full", height: "full" } },
    dark: { base: { fill: "paper.ink" } },
    mark: { base: { position: "absolute", overflow: "hidden" } },
  },
});
export type ScanCodeLook = typeof scanCodeLook;
