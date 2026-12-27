import { webLook } from "../look/web";
import { asDrawn } from "../look/slot";
import { ScanCode } from "../scan-code/scan-code.web";
import type { CodeCardLook } from "./code-card.look";
import type { CodeCardProps } from "./code-card.model";

const uiClass = webLook<CodeCardLook>("code-card");

/** A sign-up form's code, held up at a table. */
export function CodeCard({
  title,
  code,
  aroundCode = asDrawn,
  link,
  above,
  copy,
  actions,
}: CodeCardProps) {
  return (
    <div className={uiClass("frame")}>
      {above}
      <p className={uiClass("title")}>{title}</p>
      {aroundCode(<ScanCode {...code} />)}
      <div className={uiClass("link")}>
        <p className={uiClass("address", {}, "fr:break-all fr:select-text")}>
          {link}
        </p>
        {copy}
      </div>
      {actions ? <div className={uiClass("actions")}>{actions}</div> : null}
    </div>
  );
}
