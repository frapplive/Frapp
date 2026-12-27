import { webLook } from "../look/web";
import type { ScanCodeLook } from "./scan-code.look";
import { codeView, markPlace, type ScanCodeProps } from "./scan-code.model";

const uiClass = webLook<ScanCodeLook>("scan-code");

/** A code to scan, with whose it is in the middle. */
export function ScanCode({ drawing, label, mark, size }: ScanCodeProps) {
  const place = markPlace(drawing);
  return (
    <span role="img" aria-label={label} className={uiClass("tile", { size })}>
      <svg
        aria-hidden="true"
        viewBox={codeView(drawing)}
        className={uiClass("squares")}
      >
        <path d={drawing.path} className={uiClass("dark")} />
      </svg>
      {mark && place ? (
        <span aria-hidden="true" className={uiClass("mark")} style={place}>
          {mark}
        </span>
      ) : null}
    </span>
  );
}
