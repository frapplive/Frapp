import { useMemo } from "react";
import QRCode from "qrcode";

/** The white a scanner needs around a code, in its own squares. */
const QUIET_SQUARES = 4;

/**
 * A QR code drawn in the page itself: sharp at a projector's size, and there
 * with the words beside it, so a code that changes never leaves a gap.
 */
export function QrSvg({ value, label }: { value: string; label: string }) {
  const { side, path } = useMemo(() => {
    const { modules } = QRCode.create(value, { errorCorrectionLevel: "M" });
    const squares: string[] = [];
    for (let row = 0; row < modules.size; row += 1) {
      for (let column = 0; column < modules.size; column += 1) {
        if (modules.get(row, column)) {
          squares.push(`M${column} ${row}h1v1h-1z`);
        }
      }
    }
    return { side: modules.size, path: squares.join("") };
  }, [value]);
  const box = side + QUIET_SQUARES * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-QUIET_SQUARES} ${-QUIET_SQUARES} ${box} ${box}`}
      shapeRendering="crispEdges"
      className="fr:block fr:size-full"
    >
      <rect
        x={-QUIET_SQUARES}
        y={-QUIET_SQUARES}
        width={box}
        height={box}
        fill="currentColor"
        className="fr:text-main-button"
      />
      <path d={path} fill="currentColor" className="fr:text-on-main-button" />
    </svg>
  );
}
